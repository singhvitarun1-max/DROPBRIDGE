import { describe, expect, it } from 'vitest';
import {
  formatBytes,
  formatDuration,
  formatEta,
  formatPairingCode,
  formatPercent,
  formatSpeed,
  truncateMiddle,
} from './format';

describe('formatBytes', () => {
  it('formats each magnitude readably', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(1024 ** 2)).toBe('1.0 MB');
    expect(formatBytes(1024 ** 3)).toBe('1.0 GB');
    expect(formatBytes(10 * 1024 ** 3)).toBe('10 GB');
  });

  it('drops the decimal above ten so lists stay tidy', () => {
    expect(formatBytes(9.4 * 1024 ** 2)).toBe('9.4 MB');
    expect(formatBytes(482 * 1024 ** 2)).toBe('482 MB');
  });

  it('never shows fractional bytes', () => {
    expect(formatBytes(999)).toBe('999 B');
  });

  it('handles nonsense without rendering NaN to a user', () => {
    expect(formatBytes(Number.NaN)).toBe('—');
    expect(formatBytes(-1)).toBe('—');
    expect(formatBytes(Number.POSITIVE_INFINITY)).toBe('—');
  });
});

describe('formatSpeed', () => {
  it('appends a per-second suffix', () => {
    expect(formatSpeed(1024 ** 2)).toBe('1.0 MB/s');
  });

  it('shows a dash rather than "0 B/s" before there is a measurement', () => {
    expect(formatSpeed(0)).toBe('—');
    expect(formatSpeed(Number.NaN)).toBe('—');
  });
});

describe('formatDuration', () => {
  it('formats seconds, minutes and hours', () => {
    expect(formatDuration(0.4)).toBe('< 1s');
    expect(formatDuration(42)).toBe('42s');
    expect(formatDuration(200)).toBe('3m 20s');
    expect(formatDuration(3840)).toBe('1h 04m');
  });

  it('refuses to render a useless number for very long transfers', () => {
    expect(formatDuration(90_000)).toBe('> 1 day');
  });

  it('handles invalid input', () => {
    expect(formatDuration(Number.NaN)).toBe('—');
    expect(formatDuration(-5)).toBe('—');
  });
});

describe('formatEta', () => {
  it('says it is still estimating when there is no figure yet', () => {
    expect(formatEta(null)).toBe('Estimating…');
  });

  it('renders a remaining-time phrase', () => {
    expect(formatEta(200)).toBe('3m 20s left');
  });
});

describe('formatPercent', () => {
  it('keeps a decimal below ten so early progress is visible', () => {
    expect(formatPercent(0.014)).toBe('1.4%');
    expect(formatPercent(0.5)).toBe('50%');
    expect(formatPercent(1)).toBe('100%');
  });

  it('clamps out-of-range values', () => {
    expect(formatPercent(1.5)).toBe('100%');
    expect(formatPercent(-1)).toBe('0.0%');
  });
});

describe('formatPairingCode', () => {
  it('groups six digits as 3 + 3', () => {
    expect(formatPairingCode('482913')).toBe('482 913');
  });

  it('leaves anything else untouched', () => {
    expect(formatPairingCode('123')).toBe('123');
  });
});

describe('truncateMiddle', () => {
  it('leaves short names alone', () => {
    expect(truncateMiddle('holiday.mp4', 42)).toBe('holiday.mp4');
  });

  it('keeps the extension visible when shortening', () => {
    const result = truncateMiddle('a-really-very-extremely-long-file-name-here.mp4', 24);
    expect(result.endsWith('.mp4')).toBe(true);
    expect(result).toContain('…');
    expect(result.length).toBeLessThanOrEqual(24);
  });

  it('handles a name with no extension', () => {
    const result = truncateMiddle('x'.repeat(80), 20);
    expect(result.length).toBeLessThanOrEqual(20);
    expect(result).toContain('…');
  });
});
