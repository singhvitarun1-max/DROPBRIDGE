import type { DeviceInfo, DeviceKind } from '@dropbridge/protocol';

/**
 * Best-effort device identification from the user agent.
 *
 * This is cosmetic only — it decides what the other person sees in the device
 * card and nothing else. It is never used for a security or capability
 * decision, because UA strings are trivially spoofed and increasingly frozen.
 * Capability checks elsewhere feature-detect instead.
 */

export interface DetectedDevice {
  name: string;
  kind: DeviceKind;
  platform: string;
  browser: string;
  /** Marketing name when we can pin one down, e.g. "Galaxy S24". */
  model: string | null;
}

const UNKNOWN: DetectedDevice = {
  name: 'This device',
  kind: 'unknown',
  platform: 'Unknown',
  browser: 'Browser',
  model: null,
};

export function detectPlatform(ua: string, platformHint = ''): string {
  const haystack = `${ua} ${platformHint}`;

  if (/iPhone|iPod/i.test(haystack)) return 'iOS';
  if (/iPad/i.test(haystack)) return 'iPadOS';
  if (/Android/i.test(haystack)) return 'Android';
  if (/Win(dows|64|32)/i.test(haystack)) return 'Windows';
  if (/CrOS/i.test(haystack)) return 'ChromeOS';
  // Order matters: every Mac UA also contains "like Mac OS X" on iPadOS 13+,
  // so iPad is ruled out above before we get here.
  if (/Mac ?OS ?X|Macintosh/i.test(haystack)) return 'macOS';
  if (/Linux|X11/i.test(haystack)) return 'Linux';
  return 'Unknown';
}

export function detectBrowser(ua: string): string {
  // Chromium forks all carry "Chrome", so the specific ones have to be tested
  // before the generic one.
  if (/Edg\//i.test(ua)) return 'Edge';
  if (/OPR\/|Opera/i.test(ua)) return 'Opera';
  if (/SamsungBrowser/i.test(ua)) return 'Samsung Internet';
  if (/Firefox\/|FxiOS/i.test(ua)) return 'Firefox';
  if (/CriOS/i.test(ua)) return 'Chrome';
  if (/Chrome\//i.test(ua)) return 'Chrome';
  if (/Safari\//i.test(ua)) return 'Safari';
  return 'Browser';
}

export function detectKind(ua: string, platform: string): DeviceKind {
  if (platform === 'iPadOS') return 'tablet';
  if (/Tablet|PlayBook|Silk/i.test(ua)) return 'tablet';
  // Android phones say "Mobile"; Android tablets omit it.
  if (platform === 'Android') return /Mobile/i.test(ua) ? 'mobile' : 'tablet';
  if (platform === 'iOS') return 'mobile';
  if (/Mobi/i.test(ua)) return 'mobile';
  if (platform === 'Unknown') return 'unknown';
  return 'desktop';
}

/**
 * Pulls a marketing model name out of the UA where the vendor still ships one.
 * Samsung and most Android OEMs do; Apple deliberately does not.
 */
export function detectModel(ua: string): string | null {
  const samsung = /SM-[A-Z]\d{3}[A-Z]?/i.exec(ua)?.[0];
  if (samsung) return samsungModelName(samsung);

  const pixel = /Pixel \d+[a-zA-Z ]*/i.exec(ua)?.[0];
  if (pixel) return pixel.trim();

  const oneplus = /(OnePlus[\w ]{0,10})/i.exec(ua)?.[0];
  if (oneplus) return oneplus.trim();

  const android = /Android [\d.]+; ([^;)]+)/i.exec(ua)?.[1];
  if (android) {
    const cleaned = android.replace(/\bBuild\b.*$/i, '').trim();
    if (cleaned && !/^[a-z]{2}-[a-z]{2}$/i.test(cleaned)) return cleaned;
  }

  return null;
}

/** Maps the handful of Samsung codes worth naming; falls back to the raw code. */
function samsungModelName(code: string): string {
  const map: Record<string, string> = {
    'SM-S921': 'Galaxy S24',
    'SM-S926': 'Galaxy S24+',
    'SM-S928': 'Galaxy S24 Ultra',
    'SM-S911': 'Galaxy S23',
    'SM-S918': 'Galaxy S23 Ultra',
    'SM-F946': 'Galaxy Z Fold5',
    'SM-F731': 'Galaxy Z Flip5',
  };
  const prefix = code.slice(0, 7).toUpperCase();
  return map[prefix] ?? code.toUpperCase();
}

/**
 * A readable default name: "Galaxy S24", "iPhone", "Windows PC".
 *
 * The user can override this in settings; we only ever supply the first guess.
 */
export function buildDeviceName(detected: Omit<DetectedDevice, 'name'>): string {
  if (detected.model) return detected.model;

  switch (detected.platform) {
    case 'iOS':
      return 'iPhone';
    case 'iPadOS':
      return 'iPad';
    case 'macOS':
      return 'Mac';
    case 'Windows':
      return 'Windows PC';
    case 'ChromeOS':
      return 'Chromebook';
    case 'Android':
      return detected.kind === 'tablet' ? 'Android Tablet' : 'Android Phone';
    case 'Linux':
      return 'Linux PC';
    default:
      return 'This device';
  }
}

export function detectDevice(userAgent?: string): DetectedDevice {
  const ua = userAgent ?? (typeof navigator === 'undefined' ? '' : navigator.userAgent);
  if (!ua) return { ...UNKNOWN };

  const platformHint = typeof navigator === 'undefined' ? '' : (navigator.platform ?? '');
  const platform = detectPlatform(ua, platformHint);
  const browser = detectBrowser(ua);
  const kind = detectKind(ua, platform);
  const model = detectModel(ua);

  return { name: buildDeviceName({ kind, platform, browser, model }), kind, platform, browser, model };
}

/** Narrows a detected device to the wire shape the peer actually receives. */
export function toDeviceInfo(detected: DetectedDevice, overrideName?: string): DeviceInfo {
  return {
    name: (overrideName?.trim() || detected.name).slice(0, 64),
    kind: detected.kind,
    platform: detected.platform.slice(0, 32),
    browser: detected.browser.slice(0, 32),
  };
}
