/**
 * Human-facing formatting for sizes, speeds and durations.
 *
 * These run on every progress tick, so they stay allocation-light and never
 * construct an Intl formatter per call.
 */

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'] as const;

/**
 * Base-1024 sizes with base-10 labels — the convention every consumer file
 * tool uses, and the one that matches what the OS will report after the file
 * lands.
 */
export function formatBytes(bytes: number, decimals?: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes === 0) return '0 B';

  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), BYTE_UNITS.length - 1);
  const value = bytes / 1024 ** exponent;

  // One decimal below 10 keeps "9.4 MB" precise; whole numbers above keep
  // "482 MB" from looking noisy. Bytes are never fractional.
  const places = decimals ?? (exponent === 0 ? 0 : value < 10 ? 1 : 0);

  return `${value.toFixed(places)} ${BYTE_UNITS[exponent]}`;
}

export function formatSpeed(bytesPerSecond: number): string {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return '—';
  return `${formatBytes(bytesPerSecond)}/s`;
}

/**
 * Compact duration: "42s", "3m 20s", "1h 04m".
 * Anything beyond a day is reported as "> 1 day" rather than a useless number.
 */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  if (seconds < 1) return '< 1s';
  if (seconds >= 86_400) return '> 1 day';

  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);

  if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  if (mins > 0) return `${mins}m ${String(secs).padStart(2, '0')}s`;
  return `${secs}s`;
}

/** "2 min left" style copy for the progress card. */
export function formatEta(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return 'Estimating…';
  return `${formatDuration(seconds)} left`;
}

export function formatPercent(fraction: number): string {
  if (!Number.isFinite(fraction)) return '0%';
  const pct = Math.max(0, Math.min(1, fraction)) * 100;
  return `${pct < 10 ? pct.toFixed(1) : Math.round(pct)}%`;
}

const relativeTime = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
const DIVISIONS: Array<{ amount: number; unit: Intl.RelativeTimeFormatUnit }> = [
  { amount: 60, unit: 'second' },
  { amount: 60, unit: 'minute' },
  { amount: 24, unit: 'hour' },
  { amount: 7, unit: 'day' },
  { amount: 4.34524, unit: 'week' },
  { amount: 12, unit: 'month' },
  { amount: Number.POSITIVE_INFINITY, unit: 'year' },
];

export function formatRelativeTime(timestamp: number, now = Date.now()): string {
  let duration = (timestamp - now) / 1000;

  for (const division of DIVISIONS) {
    if (Math.abs(duration) < division.amount) {
      return relativeTime.format(Math.round(duration), division.unit);
    }
    duration /= division.amount;
  }
  return new Date(timestamp).toLocaleDateString();
}

export function formatDateTime(timestamp: number): string {
  return new Date(timestamp).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

/** Groups a pairing code as "482 913" for readability, without changing the value. */
export function formatPairingCode(code: string): string {
  if (code.length !== 6) return code;
  return `${code.slice(0, 3)} ${code.slice(3)}`;
}

/**
 * Shortens a long filename from the middle, keeping the extension visible —
 * the extension is usually what someone is scanning for in a list.
 */
export function truncateMiddle(text: string, max = 42): string {
  if (text.length <= max) return text;

  const dot = text.lastIndexOf('.');
  const ext = dot > 0 && text.length - dot <= 8 ? text.slice(dot) : '';
  const stem = ext ? text.slice(0, dot) : text;
  const keep = max - ext.length - 1;
  if (keep <= 4) return `${text.slice(0, max - 1)}…`;

  const head = Math.ceil(keep * 0.6);
  const tail = Math.floor(keep * 0.4);
  return `${stem.slice(0, head)}…${stem.slice(stem.length - tail)}${ext}`;
}
