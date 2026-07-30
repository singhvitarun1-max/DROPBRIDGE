import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

// jsdom implements neither of these, and several components query them on mount.
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }),
});

window.HTMLElement.prototype.scrollIntoView = vi.fn();

/**
 * jsdom does not implement `Blob.prototype.arrayBuffer`, and the Blob returned
 * by `slice()` inherits that gap — which is exactly the call the file chunker
 * relies on. Every real browser has had it since 2019; this only fills the
 * hole under test.
 */
if (typeof Blob !== 'undefined' && typeof Blob.prototype.arrayBuffer !== 'function') {
  Blob.prototype.arrayBuffer = function arrayBuffer(this: Blob): Promise<ArrayBuffer> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(this);
    });
  };
}

const globalWindow = window as unknown as Record<string, unknown>;
if (!globalWindow.ResizeObserver) {
  globalWindow.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
