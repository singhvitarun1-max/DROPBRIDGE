import { Laptop, Monitor, Smartphone, Tablet, type LucideIcon } from 'lucide-react';
import type { DeviceKind } from '@dropbridge/protocol';

/**
 * Picks an icon from the device kind, refined by platform where it is
 * unambiguous — a Mac desktop should not get the same glyph as a Windows tower.
 */
export function deviceIcon(kind: DeviceKind, platform?: string): LucideIcon {
  switch (kind) {
    case 'mobile':
      return Smartphone;
    case 'tablet':
      return Tablet;
    case 'desktop':
      return platform === 'macOS' || platform === 'ChromeOS' ? Laptop : Monitor;
    default:
      return Monitor;
  }
}
