# How Much Protein Do You Actually Need? — 10-minute video, generated from code

An evidence-graded explainer video (1920×1080, ~10 min) rendered entirely from Python:
narration (offline TTS), subtitles, animated charts and a quiet synthesized music bed.

## Run

```bash
sudo apt-get install -y ffmpeg espeak-ng mbrola mbrola-us1   # one-time
pip install pillow numpy
python3 render.py                      # -> how_much_protein.mp4 (~3 min on 4 cores)
python3 render.py --preview 8          # PNG stills of scene 8 only (fast layout check)
python3 render.py --rate 160           # slower speech -> longer video
python3 render.py --voice en-us        # plain espeak voice if MBROLA is unavailable
```

## Structure

| File | Role |
|------|------|
| `content.py` | **All editable content**: narration sentences, on-screen data, evidence grades, references, TTS pronunciation fixes |
| `render.py` | Engine: TTS → timeline → frame renderers per scene type → ffmpeg encode → audio mix |

Each scene's `items[].at` points to a narration sentence index, so visuals reveal exactly when
that sentence starts. Scene length is driven by the narration audio, so editing text re-times
everything automatically. Identical consecutive frames are reused (~1.4k unique of ~14.5k).

Scene types: `title`, `bullets`, `stat`, `calc`, `cards`, `meals`, `hbars`, `foods`, `ranges`,
`plan`, `takeaways`, `refs`. To make a video on another topic, write a new `content.py`.

## Upgrading the voice

The offline MBROLA voice sounds synthetic. For a natural voice, replace the `espeak-ng` call in
`synth_narration()` with any TTS that writes a WAV per sentence (e.g. Piper, Kokoro, ElevenLabs,
OpenAI TTS) — keep the same sample rate for every sentence.

## Content caveats

Educational, not medical advice. Food protein values and DIAAS scores are approximate.
Evidence grades shown on screen are the author's summary of the cited literature.
