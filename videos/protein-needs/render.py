#!/usr/bin/env python3
"""Render content.py into an MP4 with narration, subtitles and animated slides.

Pipeline (each stage is a function, so stages can be swapped independently):
  1. synth_narration()  per-sentence TTS (espeak-ng + MBROLA) -> timings + voice track
  2. make_music()       quiet synthesized ambient pad
  3. render_video()     PIL frames piped into ffmpeg (identical frames are reused)
  4. mux()              video + mixed audio -> final MP4

Usage:  python3 render.py [--rate 160] [--fps 24] [--voice mb-us1] [--preview SCENE_INDEX]
Requires: ffmpeg, espeak-ng (+ mbrola voice, optional), Pillow, numpy.
"""
import argparse
import math
import os
import re
import subprocess
import wave

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from content import SCENES, TITLE, TTS_REPLACE

HERE = os.path.dirname(os.path.abspath(__file__))
BUILD = os.path.join(HERE, "build")
W, H = 1920, 1080
MX = 120  # horizontal margin

# Timing (seconds)
LEAD, TAIL, GAP = 0.7, 1.1, 0.32
ANIM = 0.55  # element reveal duration

# Palette
BG_TOP, BG_BOT = (12, 18, 34), (17, 26, 46)
TEXT, MUTED, DIM = (241, 245, 249), (148, 163, 184), (71, 85, 105)
COL = {
    "teal": (45, 212, 191), "amber": (245, 158, 11), "sky": (56, 189, 248),
    "rose": (251, 113, 133), "muted": (148, 163, 184), "good": (52, 211, 153),
    "bad": (248, 113, 113), "warn": (251, 191, 36), "violet": (167, 139, 250),
}
EV_COL = {"Strong": COL["good"], "Moderate": COL["amber"], "Weak": COL["bad"], "Expert opinion": COL["violet"]}
PANEL = (24, 35, 60)

FONT_DIR = "/usr/share/fonts/opentype/inter"
_fonts = {}


def font(size, weight="Regular"):
    key = (size, weight)
    if key not in _fonts:
        _fonts[key] = ImageFont.truetype(os.path.join(FONT_DIR, f"Inter-{weight}.otf"), size)
    return _fonts[key]


# ---------------------------------------------------------------- helpers
def ease(x):
    x = max(0.0, min(1.0, x))
    return 1 - (1 - x) ** 3


def mix(c, bg, a):
    return tuple(int(bg[i] + (c[i] - bg[i]) * a) for i in range(3))


def wrap(text, f, maxw):
    lines, cur = [], ""
    for word in text.split():
        trial = (cur + " " + word).strip()
        if f.getlength(trial) <= maxw:
            cur = trial
        else:
            if cur:
                lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines


def text_block(d, xy, text, f, fill, maxw, spacing=1.25):
    x, y = xy
    for ln in wrap(text, f, maxw):
        d.text((x, y), ln, font=f, fill=fill)
        y += int(f.size * spacing)
    return y


def make_bg():
    g = np.linspace(0, 1, H)[:, None]
    arr = (np.array(BG_TOP)[None, None, :] * (1 - g[..., None]) + np.array(BG_BOT)[None, None, :] * g[..., None])
    arr = np.repeat(arr, W, axis=1).astype(np.uint8)
    img = Image.fromarray(arr, "RGB")
    d = ImageDraw.Draw(img)
    # faint decorative circles
    for cx, cy, r, c in [(1750, 140, 260, (20, 40, 60)), (120, 1000, 220, (18, 32, 56))]:
        d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=c, width=3)
    return img


BG = None
BGC = (14, 22, 40)  # approximate bg colour used for fades


# ---------------------------------------------------------------- narration
def tts_text(s):
    for a, b in TTS_REPLACE:
        s = s.replace(a, b)
    s = s.replace("–", " to ").replace("—", ", ").replace("%", " percent")
    s = re.sub(r"(\d)\s?g\b", r"\1 grams", s)
    s = s.replace("g/kg", "grams per kilogram")
    return s


def read_wav(path):
    with wave.open(path) as w:
        sr = w.getframerate()
        data = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)
    return sr, data


def synth_narration(voice, rate):
    os.makedirs(os.path.join(BUILD, "tts"), exist_ok=True)
    sr_ref, timeline, segments, t = None, [], [], 0.0
    for si, sc in enumerate(SCENES):
        starts, ends = [], []
        t_scene0 = t
        cur = LEAD
        for li, line in enumerate(sc["lines"]):
            p = os.path.join(BUILD, "tts", f"s{si:02d}_{li:02d}.wav")
            subprocess.run(["espeak-ng", "-v", voice, "-s", str(rate), "-w", p, tts_text(line)],
                           check=True, stderr=subprocess.DEVNULL)
            sr, data = read_wav(p)
            sr_ref = sr_ref or sr
            assert sr == sr_ref, "mixed sample rates"
            dur = len(data) / sr
            starts.append(cur)
            ends.append(cur + dur)
            segments.append((t_scene0 + cur, data))
            cur += dur + GAP
        dur_scene = cur - GAP + TAIL
        timeline.append({"start": t_scene0, "dur": dur_scene, "starts": starts, "ends": ends})
        t += dur_scene
    total = t
    track = np.zeros(int(total * sr_ref) + sr_ref, dtype=np.int16)
    for t0, data in segments:
        i = int(t0 * sr_ref)
        track[i:i + len(data)] = data
    path = os.path.join(BUILD, "voice.wav")
    with wave.open(path, "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(sr_ref)
        w.writeframes(track.tobytes())
    return timeline, total, path


def make_music(total, sr=44100):
    """Soft evolving pad: four 7th chords, slow attack/release, very quiet."""
    chords = [[130.81, 164.81, 196.00, 246.94], [110.00, 130.81, 164.81, 196.00],
              [87.31, 110.00, 130.81, 164.81], [98.00, 123.47, 146.83, 196.00]]
    seg = 8.0
    n = int(total * sr)
    out = np.zeros(n, dtype=np.float32)
    seg_n = int(seg * sr)
    env = np.ones(seg_n + sr * 2, dtype=np.float32)
    a = int(2.5 * sr)
    env[:a] = np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    env[-a:] = np.cos(np.linspace(0, np.pi / 2, a)) ** 2
    tt = np.arange(len(env)) / sr
    k = 0
    for start in range(0, n, seg_n):
        sig = np.zeros(len(env), dtype=np.float32)
        for f in chords[k % 4]:
            sig += np.sin(2 * np.pi * f * tt) + 0.25 * np.sin(2 * np.pi * 2 * f * tt + 0.3)
        sig *= env
        end = min(n, start + len(env))
        out[start:end] += sig[: end - start]
        k += 1
    fade = int(3 * sr)
    out[:fade] *= np.linspace(0, 1, fade)
    out[-fade:] *= np.linspace(1, 0, fade)
    out = out / (np.abs(out).max() + 1e-9) * 0.06
    path = os.path.join(BUILD, "music.wav")
    with wave.open(path, "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(sr)
        w.writeframes((out * 32767).astype(np.int16).tobytes())
    return path


# ---------------------------------------------------------------- chrome (header, subtitles, progress)
def draw_header(d, sc, a):
    if sc["type"] == "title":
        return
    if sc["chapter"]:
        d.text((MX, 62), sc["chapter"].upper(), font=font(26, "SemiBold"), fill=mix(COL["teal"], BGC, a))
    d.text((MX, 100), sc["title"], font=font(62, "Bold"), fill=mix(TEXT, BGC, a))
    ev = sc.get("evidence")
    if ev:
        label = f"EVIDENCE: {ev.upper()}"
        f = font(24, "SemiBold")
        tw = f.getlength(label)
        x1 = W - MX
        x0 = x1 - tw - 56
        c = EV_COL[ev]
        d.rounded_rectangle((x0, 70, x1, 116), radius=23, outline=mix(c, BGC, a), width=2)
        d.ellipse((x0 + 18, 87, x0 + 30, 99), fill=mix(c, BGC, a))
        d.text((x0 + 40, 79), label, font=f, fill=mix(c, BGC, a))


def draw_subtitle(d, text):
    if not text:
        return
    f = font(36, "Medium")
    lines = wrap(text, f, 1500)[:3]
    lh = 48
    bh = lh * len(lines) + 30
    y0 = 1048 - bh
    bw = max(f.getlength(ln) for ln in lines) + 60
    x0 = (W - bw) / 2
    d.rounded_rectangle((x0, y0, x0 + bw, y0 + bh), radius=16, fill=(6, 10, 20))
    for i, ln in enumerate(lines):
        d.text((W / 2, y0 + 15 + i * lh + 2), ln, font=f, fill=TEXT, anchor="mt")


def draw_progress(d, frac):
    d.rectangle((0, H - 6, W, H), fill=(30, 41, 59))
    d.rectangle((0, H - 6, int(W * frac), H), fill=COL["teal"])


# ---------------------------------------------------------------- scene renderers
# Each gets (img, d, sc, A) where A[i] is the 0..1 reveal progress of sc["items"][i].
TOP = 230  # content top
BOT = 860  # content bottom (subtitles live below)


def r_title(img, d, sc, A):
    a0, a1, a2 = A
    y = 300 - 30 * (1 - a0)
    for i, ln in enumerate(wrap(sc["title"], font(92, "ExtraBold"), 1500)):
        d.text((W / 2, y + i * 112), ln, font=font(92, "ExtraBold"), fill=mix(TEXT, BGC, a0), anchor="mt")
    d.rectangle((W / 2 - 80 * a0, 545, W / 2 + 80 * a0, 551), fill=COL["teal"])
    d.text((W / 2, 585), sc["subtitle"], font=font(42, "Medium"), fill=mix(MUTED, BGC, a1), anchor="mt")
    if a2 > 0:
        f = font(28, "SemiBold")
        labels = sc["agenda"]
        gap = 18
        widths = [f.getlength(l) + 48 for l in labels]
        x = (W - (sum(widths) + gap * (len(labels) - 1))) / 2
        for i, (l, w) in enumerate(zip(labels, widths)):
            ai = ease(a2 * len(labels) - i)
            c = mix(COL["teal"], BGC, ai)
            d.rounded_rectangle((x, 700, x + w, 752), radius=26, outline=c, width=2)
            d.text((x + w / 2, 726), l, font=f, fill=mix(TEXT, BGC, ai), anchor="mm")
            x += w + gap


def bullet(d, x, y, text, a, maxw, size=44, dot=COL["teal"]):
    xo = x - 30 * (1 - a)
    d.ellipse((xo, y + size * 0.38, xo + 16, y + size * 0.38 + 16), fill=mix(dot, BGC, a))
    return text_block(d, (xo + 40, y), text, font(size, "Medium"), mix(TEXT, BGC, a), maxw - 40)


def r_bullets(img, d, sc, A):
    y = TOP + 40
    tagged = any("tag" in it for it in sc["items"])
    for it, a in zip(sc["items"], A):
        if a <= 0:
            y += 120 if tagged else 130
            continue
        if tagged:
            c = COL[it["tc"]]
            f = font(24, "Bold")
            d.rounded_rectangle((MX - 20 * (1 - a), y + 4, MX + 170 - 20 * (1 - a), y + 46), radius=10,
                                outline=mix(c, BGC, a), width=2)
            d.text((MX + 85 - 20 * (1 - a), y + 25), it["tag"], font=f, fill=mix(c, BGC, a), anchor="mm")
            ny = text_block(d, (MX + 200, y), it["text"], font(40, "Medium"), mix(TEXT, BGC, a), W - 2 * MX - 200)
            y = max(ny, y + 60) + 52
        else:
            ny = bullet(d, MX, y, it["text"], a, W - 2 * MX, size=50)
            y = ny + 62


def r_stat(img, d, sc, A):
    a = A[0]
    # left panel
    d.rounded_rectangle((MX, TOP + 20, MX + 640, BOT - 20), radius=28, fill=mix(PANEL, BGC, a))
    cx = MX + 320
    size = 190 if len(sc["stat"]) <= 4 else 150
    d.text((cx, TOP + 230 - 20 * (1 - a)), sc["stat"], font=font(size, "ExtraBold"), fill=mix(COL["teal"], BGC, a),
           anchor="mm")
    d.text((cx, TOP + 360), sc["unit"], font=font(32, "SemiBold"), fill=mix(TEXT, BGC, a), anchor="mm")
    y = TOP + 430
    for ln in sc["caption"].split("\n"):
        for w_ in wrap(ln, font(28), 560):
            d.text((cx, y), w_, font=font(28), fill=mix(MUTED, BGC, a), anchor="mt")
            y += 38
    # right bullets
    y = TOP + 50
    for it, ai in zip(sc["items"][1:], A[1:]):
        if ai > 0:
            y = bullet(d, MX + 720, y, it["text"], ai, W - MX - (MX + 720), size=40) + 40
        else:
            y += 100


def r_calc(img, d, sc, A):
    a = A[0]
    d.rounded_rectangle((MX, TOP + 10, W - MX, TOP + 120), radius=24, fill=mix(PANEL, BGC, a))
    d.text((W / 2, TOP + 65), sc["formula"], font=font(48, "SemiBold"), fill=mix(TEXT, BGC, a), anchor="mm")
    rows = [it for it in sc["items"] if "kg" in it]
    ra = [ai for it, ai in zip(sc["items"], A) if "kg" in it]
    y = TOP + 170
    bx0, bx1 = MX + 380, W - MX - 200
    for it, ai in zip(rows, ra):
        if ai > 0:
            d.text((MX + 20, y + 26), f"{it['kg']} kg", font=font(44, "SemiBold"), fill=mix(TEXT, BGC, ai), anchor="lm")
            d.text((MX + 250, y + 26), "→", font=font(44), fill=mix(MUTED, BGC, ai), anchor="lm")
            L = (bx1 - bx0) * it["g"] / 80 * ai
            d.rounded_rectangle((bx0, y + 4, bx0 + max(L, 24), y + 48), radius=22, fill=mix(COL["teal"], BGC, ai))
            d.text((bx0 + L + 24, y + 26), f"{round(it['g'] * ai)} g/day", font=font(42, "Bold"),
                   fill=mix(COL["teal"], BGC, ai), anchor="lm")
        y += 76
    note = sc["items"][-1]
    an = A[-1]
    if an > 0:
        d.rounded_rectangle((MX, BOT - 70, W - MX, BOT + 10), radius=18, outline=mix(COL["violet"], BGC, an), width=2)
        d.text((W / 2, BOT - 30), note["text"], font=font(32, "Medium"), fill=mix(TEXT, BGC, an), anchor="mm")


def r_cards(img, d, sc, A):
    cw, ch, g = (W - 2 * MX - 40) / 2, 290, 40
    for i, (it, a) in enumerate(zip(sc["items"], A)):
        x = MX + (i % 2) * (cw + g)
        y = TOP + 20 + (i // 2) * (ch + 30) + 30 * (1 - a)
        if a <= 0:
            continue
        d.rounded_rectangle((x, y, x + cw, y + ch), radius=26, fill=mix(PANEL, BGC, a))
        d.text((x + 40, y + 34), it["head"], font=font(40, "Bold"), fill=mix(TEXT, BGC, a))
        d.text((x + 40, y + 92), it["big"], font=font(84, "ExtraBold"), fill=mix(COL["teal"], BGC, a))
        bw = font(84, "ExtraBold").getlength(it["big"])
        if "%" not in it["big"]:
            d.text((x + 60 + bw, y + 138), "g/kg/day", font=font(30, "SemiBold"), fill=mix(MUTED, BGC, a))
        text_block(d, (x + 40, y + 200), it["note"], font(27), mix(MUTED, BGC, a), cw - 80)
        c = EV_COL[it["ev"]]
        lab = it["ev"].upper()
        f = font(20, "Bold")
        tw = f.getlength(lab)
        d.rounded_rectangle((x + cw - tw - 64, y + 34, x + cw - 30, y + 70), radius=18, outline=mix(c, BGC, a), width=2)
        d.text((x + cw - 47 - tw / 2, y + 52), lab, font=f, fill=mix(c, BGC, a), anchor="mm")


def r_meals(img, d, sc, A):
    # left: two bar groups
    target_a = A[0]
    groups = [(it, a) for it, a in zip(sc["items"], A) if it.get("kind") == "group"]
    myths = [(it, a) for it, a in zip(sc["items"], A) if it.get("kind") == "myth"]
    gx0, gx1 = MX, 1060
    base, top = BOT - 70, TOP + 90
    scale = (base - top) / 60
    gw = (gx1 - gx0) / 2
    if target_a > 0:
        ty = base - 30 * scale
        x = gx0
        while x < gx1 - 10:
            d.line((x, ty, min(x + 18, gx1), ty), fill=mix(COL["amber"], BGC, target_a), width=3)
            x += 30
        d.text((gx0, TOP + 20), "≈ 25–40 g per meal (0.3–0.4 g/kg)", font=font(32, "SemiBold"),
               fill=mix(COL["amber"], BGC, target_a))
    for gi, (it, a) in enumerate(groups):
        x0 = gx0 + gi * gw + 30
        bw = (gw - 80) / 4 - 14
        for k, v in enumerate(it["vals"]):
            ak = ease(a * 1.4 - k * 0.1) if a > 0 else 0
            if ak <= 0:
                continue
            bx = x0 + k * (bw + 14)
            hgt = v * scale * ak
            c = COL["teal"] if gi == 1 else COL["rose"]
            d.rounded_rectangle((bx, base - hgt, bx + bw, base), radius=10, fill=mix(c, BGC, ak))
            d.text((bx + bw / 2, base - hgt - 12), f"{v} g", font=font(26, "Bold"), fill=mix(TEXT, BGC, ak), anchor="mb")
            d.text((bx + bw / 2, base + 14), sc["meal_names"][k], font=font(20), fill=mix(MUTED, BGC, ak),
                   anchor="mt")
        if a > 0:
            d.text((x0 + (gw - 80) / 2, base + 50), it["name"], font=font(30, "Bold"), fill=mix(TEXT, BGC, a),
                   anchor="mt")
    d.line((gx0, base, gx1, base), fill=DIM, width=2)
    # right: myth cards
    mx0 = 1130
    for i, (it, a) in enumerate(myths):
        if a <= 0:
            continue
        y = TOP + 20 + i * 300 + 20 * (1 - a)
        d.rounded_rectangle((mx0, y, W - MX, y + 270), radius=24, fill=mix(PANEL, BGC, a))
        d.rectangle((mx0, y + 24, mx0 + 6, y + 246), fill=mix(COL["bad"], BGC, a))
        ny = text_block(d, (mx0 + 40, y + 30), it["head"], font(34, "Bold"), mix(COL["bad"], BGC, a), W - MX - mx0 - 70)
        text_block(d, (mx0 + 40, ny + 16), "Evidence: " + it["body"], font(30), mix(TEXT, BGC, a), W - MX - mx0 - 70)


def r_hbars(img, d, sc, A):
    bars = [(it, a) for it, a in zip(sc["items"], A) if "v" in it]
    x0, x1 = MX + 470, W - MX - 140
    vmax = 1.3
    rh = 66
    y0 = TOP + 30
    # threshold line
    tx = x0 + (x1 - x0) * 1.0 / vmax
    for y in range(int(y0 - 10), int(y0 + rh * len(bars)), 22):
        d.line((tx, y, tx, y + 12), fill=MUTED, width=2)
    d.text((tx, y0 - 22), "1.0 = excellent", font=font(24, "SemiBold"), fill=MUTED, anchor="mb")
    for i, (it, a) in enumerate(bars):
        y = y0 + i * rh
        if a <= 0:
            continue
        c = COL["amber"] if it["src"] == "animal" else COL["teal"]
        d.text((x0 - 24, y + 24), it["label"], font=font(32, "Medium"), fill=mix(TEXT, BGC, a), anchor="rm")
        L = (x1 - x0) * it["v"] / vmax * a
        d.rounded_rectangle((x0, y + 4, x0 + max(L, 20), y + 44), radius=12, fill=mix(c, BGC, a))
        d.text((x0 + L + 16, y + 24), f"~{it['v']:.2f}", font=font(30, "Bold"), fill=mix(c, BGC, a), anchor="lm")
    # legend
    ly = y0 + rh * len(bars) + 10
    for k, (lab, c) in enumerate([("Animal", COL["amber"]), ("Plant", COL["teal"])]):
        lx = x0 + k * 220
        d.rounded_rectangle((lx, ly, lx + 28, ly + 28), radius=6, fill=c)
        d.text((lx + 40, ly + 14), lab, font=font(28), fill=MUTED, anchor="lm")
    combo = [(it, a) for it, a in zip(sc["items"], A) if it.get("kind") == "combo"]
    for it, a in combo:
        if a > 0:
            d.text((x0 + 440, ly + 14), "✓  " + it["text"], font=font(28, "SemiBold"),
                   fill=mix(COL["good"], BGC, a), anchor="lm")
    d.text((MX, BOT + 4), sc["footnote"], font=font(22), fill=DIM)


def r_foods(img, d, sc, A):
    y = TOP
    rh = 62
    d.text((MX, y), "FOOD", font=font(24, "Bold"), fill=MUTED)
    d.text((MX + 720, y), "SERVING", font=font(24, "Bold"), fill=MUTED)
    d.text((MX + 1110, y), "PROTEIN (approx.)", font=font(24, "Bold"), fill=MUTED)
    y += 46
    bx0, bx1 = MX + 1110, W - MX - 120
    for it, a in zip(sc["items"], A):
        if a > 0:
            d.text((MX, y + 22), it["food"], font=font(36, "SemiBold"), fill=mix(TEXT, BGC, a), anchor="lm")
            d.text((MX + 720, y + 22), it["serv"], font=font(32), fill=mix(MUTED, BGC, a), anchor="lm")
            L = (bx1 - bx0) * it["g"] / 35 * a
            d.rounded_rectangle((bx0, y + 4, bx0 + max(L, 16), y + 40), radius=10, fill=mix(COL["teal"], BGC, a))
            lab = "20–25 g" if it["food"].startswith("Whey") else f"{it['g']} g"
            d.text((bx0 + L + 16, y + 22), lab, font=font(32, "Bold"), fill=mix(COL["teal"], BGC, a), anchor="lm")
        d.line((MX, y + rh - 10, W - MX, y + rh - 10), fill=(30, 42, 66), width=1)
        y += rh
    d.text((MX, BOT + 4), sc["footnote"], font=font(22), fill=DIM)


def r_ranges(img, d, sc, A):
    x0, x1 = MX + 520, W - MX - 40
    vmax = 3.0
    rh = 80
    y0 = TOP + 60
    n = len(sc["items"])

    def X(v):
        return x0 + (x1 - x0) * v / vmax

    for t in [0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0]:
        d.line((X(t), y0 - 20, X(t), y0 + rh * n), fill=(30, 42, 66), width=2)
        d.text((X(t), y0 - 28), f"{t:g}", font=font(26, "SemiBold"), fill=MUTED, anchor="mb")
    for i, (it, a) in enumerate(zip(sc["items"], A)):
        y = y0 + i * rh
        if a <= 0:
            continue
        c = COL[it["c"]]
        d.text((x0 - 30, y + 30), it["label"], font=font(36, "SemiBold"), fill=mix(TEXT, BGC, a), anchor="rm")
        lo, hi = it["lo"], it["hi"]
        if "ext" in it:
            d.rounded_rectangle((X(lo), y + 10, X(lo) + (X(it["ext"]) - X(lo)) * a, y + 50), radius=20,
                                fill=mix(mix(c, BGC, 0.35), BGC, a))
        if hi == lo:
            d.ellipse((X(lo) - 18, y + 12, X(lo) + 18, y + 48), fill=mix(c, BGC, a))
            lab = f"{lo:g}"
            end = X(lo) + 18
        else:
            d.rounded_rectangle((X(lo), y + 10, X(lo) + (X(hi) - X(lo)) * a, y + 50), radius=20, fill=mix(c, BGC, a))
            lab = f"{lo:g}–{hi:g}"
            end = X(it.get("ext", hi))
        d.text((end + 18, y + 30), lab, font=font(32, "Bold"), fill=mix(c, BGC, a), anchor="lm")
    d.text((MX, BOT + 4), sc["footnote"], font=font(22), fill=DIM)


def r_plan(img, d, sc, A):
    steps = [(it, a) for it, a in zip(sc["items"], A) if it["kind"] == "step"]
    meals = [(it, a) for it, a in zip(sc["items"], A) if it["kind"] == "meal"]
    y = TOP + 30
    for i, (it, a) in enumerate(steps):
        if a > 0:
            c = mix(COL["teal"], BGC, a)
            d.ellipse((MX, y, MX + 64, y + 64), fill=c)
            d.text((MX + 32, y + 32), str(i + 1), font=font(34, "Bold"), fill=BG_TOP, anchor="mm")
            text_block(d, (MX + 90, y + 10), it["text"], font(36, "Medium"), mix(TEXT, BGC, a), 700)
        y += 140
    # example day card
    cx0, cx1 = 1040, W - MX
    any_a = max((a for _, a in meals), default=0)
    if any_a > 0:
        d.rounded_rectangle((cx0, TOP + 10, cx1, BOT), radius=26, fill=mix(PANEL, BGC, any_a))
        d.text((cx0 + 40, TOP + 40), "Example day · 70 kg, lifting (target ≈112 g)", font=font(30, "Bold"),
               fill=mix(COL["amber"], BGC, any_a))
        yy = TOP + 110
        tot = 0
        for it, a in meals:
            if a > 0:
                d.text((cx0 + 40, yy), it["name"], font=font(30, "Bold"), fill=mix(TEXT, BGC, a))
                d.text((cx0 + 40, yy + 42), it["food"], font=font(28), fill=mix(MUTED, BGC, a))
                d.text((cx1 - 40, yy + 20), f"~{it['g']} g", font=font(38, "Bold"), fill=mix(COL["teal"], BGC, a),
                       anchor="ra")
                tot += it["g"] * a
            yy += 112
        d.line((cx0 + 40, BOT - 80, cx1 - 40, BOT - 80), fill=DIM, width=2)
        d.text((cx0 + 40, BOT - 58), "Total", font=font(32, "Bold"), fill=mix(TEXT, BGC, any_a))
        d.text((cx1 - 40, BOT - 58), f"~{round(tot)} g", font=font(38, "ExtraBold"), fill=mix(COL["teal"], BGC, any_a),
               anchor="ra")


def r_takeaways(img, d, sc, A):
    y = TOP + 30
    for it, a in zip(sc["items"], A):
        if a > 0:
            x = MX - 30 * (1 - a)
            d.rounded_rectangle((x, y, x + 56, y + 56), radius=14, fill=mix(COL["teal"], BGC, a))
            d.line((x + 14, y + 29, x + 25, y + 40, x + 43, y + 17), fill=BG_TOP, width=6, joint="curve")
            text_block(d, (x + 84, y + 4), it["text"], font(46, "SemiBold"), mix(TEXT, BGC, a), W - 2 * MX - 90)
        y += 118


def r_refs(img, d, sc, A):
    a = A[0]
    refs = sc["refs"]
    half = math.ceil(len(refs) / 2)
    f = font(25)
    for col in range(2):
        x = MX + col * 850
        y = TOP + 10
        for r in refs[col * half:(col + 1) * half]:
            d.text((x, y), "• " + r, font=f, fill=mix(MUTED, BGC, a))
            y += 50
    d.text((W / 2, BOT - 10), "Educational content — not medical advice. Consult a professional for personal needs.",
           font=font(28, "SemiBold"), fill=mix(COL["amber"], BGC, a), anchor="mm")


RENDER = {
    "title": r_title, "bullets": r_bullets, "stat": r_stat, "calc": r_calc, "cards": r_cards, "meals": r_meals,
    "hbars": r_hbars, "foods": r_foods, "ranges": r_ranges, "plan": r_plan, "takeaways": r_takeaways,
    "refs": r_refs,
}


# ---------------------------------------------------------------- frame assembly
def scene_state(sc, tl, t):
    """Quantized animation state for scene-local time t (used as a cache key)."""
    q = lambda x: round(x * 30) / 30
    reveal = [q(ease((t - tl["starts"][it["at"]] + 0.05) / ANIM)) for it in sc["items"]]
    head = q(ease(t / ANIM))
    sub_idx = -1
    for i, (s, e) in enumerate(zip(tl["starts"], tl["ends"])):
        if s - 0.05 <= t <= e + GAP * 0.8:
            sub_idx = i
    fade = q(min(1.0, (tl["dur"] - t) / 0.35)) if t > tl["dur"] - 0.35 else 1.0
    return head, tuple(reveal), sub_idx, fade


def draw_frame(si, state, frac):
    sc = SCENES[si]
    head, reveal, sub_idx, fade = state
    img = BG.copy()
    d = ImageDraw.Draw(img)
    draw_header(d, sc, head)
    RENDER[sc["type"]](img, d, sc, list(reveal))
    if fade < 1.0:
        img = Image.blend(BG, img, max(0.0, fade))
        d = ImageDraw.Draw(img)
    draw_subtitle(d, sc["lines"][sub_idx] if sub_idx >= 0 else "")
    draw_progress(d, frac)
    return img


def render_video(timeline, total, fps, out_path):
    nframes = int(math.ceil(total * fps))
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
           "-r", str(fps), "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-tune", "stillimage",
           "-crf", "20", "-pix_fmt", "yuv420p", out_path]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    last_key, last_bytes, drawn = None, None, 0
    si = 0
    for fi in range(nframes):
        t = fi / fps
        while si < len(timeline) - 1 and t >= timeline[si + 1]["start"]:
            si += 1
        tl = timeline[si]
        state = scene_state(SCENES[si], tl, t - tl["start"])
        frac = round(t / total * 200) / 200
        key = (si, state, frac)
        if key != last_key:
            last_bytes = draw_frame(si, state, frac).tobytes()
            last_key = key
            drawn += 1
        proc.stdin.write(last_bytes)
        if fi % (fps * 30) == 0:
            print(f"  frame {fi}/{nframes}  ({drawn} unique drawn)", flush=True)
    proc.stdin.close()
    proc.wait()
    print(f"  done: {nframes} frames, {drawn} unique")


def mux(video, voice, music, out):
    subprocess.run([
        "ffmpeg", "-y", "-loglevel", "error", "-i", video, "-i", voice, "-i", music,
        "-filter_complex",
        "[1:a]aresample=44100,highpass=f=70,acompressor=threshold=-18dB:ratio=3,volume=1.6[v];"
        "[2:a]lowpass=f=1800,volume=1.0[m];[v][m]amix=inputs=2:duration=first:normalize=0,"
        "alimiter=limit=0.95[a]",
        "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest",
        "-movflags", "+faststart", out], check=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--rate", type=int, default=168, help="speech words per minute")
    ap.add_argument("--fps", type=int, default=24)
    ap.add_argument("--voice", default="mb-us1", help="espeak-ng voice, e.g. mb-us1 or en-us")
    ap.add_argument("--preview", type=int, default=None, help="write PNG stills of one scene and exit")
    ap.add_argument("--out", default=os.path.join(HERE, "how_much_protein.mp4"))
    args = ap.parse_args()

    global BG
    BG = make_bg()
    os.makedirs(BUILD, exist_ok=True)
    print("1/4 synthesizing narration ...")
    timeline, total, voice = synth_narration(args.voice, args.rate)
    print(f"    total duration: {int(total // 60)}:{total % 60:04.1f}")
    for i, (sc, tl) in enumerate(zip(SCENES, timeline)):
        print(f"    scene {i:2d} {sc['type']:9s} {tl['dur']:6.1f}s  {sc['title'][:50]}")

    if args.preview is not None:
        si = args.preview
        tl = timeline[si]
        for k, t in enumerate([tl["dur"] * 0.3, tl["dur"] - 0.6]):
            draw_frame(si, scene_state(SCENES[si], tl, t), 0.5).save(os.path.join(BUILD, f"preview_{si:02d}_{k}.png"))
        print("    previews written to", BUILD)
        return

    print("2/4 generating music ...")
    music = make_music(total + 1)
    print("3/4 rendering frames ...")
    silent = os.path.join(BUILD, "video_silent.mp4")
    render_video(timeline, total, args.fps, silent)
    print("4/4 muxing ...")
    mux(silent, voice, music, args.out)
    print("wrote", args.out)


if __name__ == "__main__":
    main()
