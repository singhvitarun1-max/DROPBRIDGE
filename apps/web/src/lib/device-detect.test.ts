import { describe, expect, it } from 'vitest';
import {
  buildDeviceName,
  detectBrowser,
  detectKind,
  detectModel,
  detectPlatform,
  toDeviceInfo,
} from './device-detect';

const UA = {
  windowsChrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  windowsEdge:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  macSafari:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15',
  iphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1',
  ipad:
    'Mozilla/5.0 (iPad; CPU OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1',
  galaxyS24:
    'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  pixel:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  androidTablet:
    'Mozilla/5.0 (Linux; Android 13; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  linuxFirefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
  chromebook:
    'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

describe('detectPlatform', () => {
  it('identifies each platform', () => {
    expect(detectPlatform(UA.windowsChrome)).toBe('Windows');
    expect(detectPlatform(UA.macSafari)).toBe('macOS');
    expect(detectPlatform(UA.iphone)).toBe('iOS');
    expect(detectPlatform(UA.galaxyS24)).toBe('Android');
    expect(detectPlatform(UA.linuxFirefox)).toBe('Linux');
    expect(detectPlatform(UA.chromebook)).toBe('ChromeOS');
  });

  it('does not mistake an iPad for a Mac, despite "like Mac OS X"', () => {
    expect(detectPlatform(UA.ipad)).toBe('iPadOS');
  });

  it('falls back to Unknown for an unrecognised agent', () => {
    expect(detectPlatform('something else entirely')).toBe('Unknown');
  });
});

describe('detectBrowser', () => {
  it('picks the specific Chromium fork over generic Chrome', () => {
    expect(detectBrowser(UA.windowsEdge)).toBe('Edge');
    expect(detectBrowser(UA.windowsChrome)).toBe('Chrome');
  });

  it('identifies Safari and Firefox', () => {
    expect(detectBrowser(UA.macSafari)).toBe('Safari');
    expect(detectBrowser(UA.linuxFirefox)).toBe('Firefox');
  });
});

describe('detectKind', () => {
  it('separates phones from tablets from desktops', () => {
    expect(detectKind(UA.iphone, 'iOS')).toBe('mobile');
    expect(detectKind(UA.ipad, 'iPadOS')).toBe('tablet');
    expect(detectKind(UA.galaxyS24, 'Android')).toBe('mobile');
    expect(detectKind(UA.windowsChrome, 'Windows')).toBe('desktop');
  });

  it('treats an Android agent without "Mobile" as a tablet', () => {
    expect(detectKind(UA.androidTablet, 'Android')).toBe('tablet');
  });
});

describe('detectModel', () => {
  it('maps a known Samsung code to its marketing name', () => {
    expect(detectModel(UA.galaxyS24)).toBe('Galaxy S24');
  });

  it('reads a Pixel model directly', () => {
    expect(detectModel(UA.pixel)).toBe('Pixel 8 Pro');
  });

  it('returns null for Apple, which does not publish a model', () => {
    expect(detectModel(UA.iphone)).toBeNull();
    expect(detectModel(UA.macSafari)).toBeNull();
  });
});

describe('buildDeviceName', () => {
  it('prefers a real model name when we have one', () => {
    expect(
      buildDeviceName({ kind: 'mobile', platform: 'Android', browser: 'Chrome', model: 'Galaxy S24' }),
    ).toBe('Galaxy S24');
  });

  it('falls back to a friendly platform name', () => {
    expect(buildDeviceName({ kind: 'mobile', platform: 'iOS', browser: 'Safari', model: null })).toBe(
      'iPhone',
    );
    expect(
      buildDeviceName({ kind: 'desktop', platform: 'Windows', browser: 'Chrome', model: null }),
    ).toBe('Windows PC');
    expect(
      buildDeviceName({ kind: 'tablet', platform: 'Android', browser: 'Chrome', model: null }),
    ).toBe('Android Tablet');
  });
});

describe('toDeviceInfo', () => {
  const detected = {
    name: 'Windows PC',
    kind: 'desktop' as const,
    platform: 'Windows',
    browser: 'Chrome',
    model: null,
  };

  it('uses the detected name by default', () => {
    expect(toDeviceInfo(detected).name).toBe('Windows PC');
  });

  it('lets the user override the name', () => {
    expect(toDeviceInfo(detected, "Tarun's Windows PC").name).toBe("Tarun's Windows PC");
  });

  it('ignores a blank override', () => {
    expect(toDeviceInfo(detected, '   ').name).toBe('Windows PC');
  });

  it('truncates to the length the wire schema accepts', () => {
    expect(toDeviceInfo(detected, 'x'.repeat(200)).name.length).toBe(64);
  });
});
