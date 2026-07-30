'use client';

import * as React from 'react';
import type { DeviceInfo } from '@dropbridge/protocol';
import { detectDevice, toDeviceInfo, type DetectedDevice } from '@/lib/device-detect';
import {
  DEFAULT_SETTINGS,
  settingsStore,
  type Settings,
} from '@/services/storage/settings';

interface SettingsContextValue {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  reset: () => void;
  /** What the UA says this device is, before any user override. */
  detected: DetectedDevice;
  /** The name actually shown to peers. */
  deviceName: string;
  /** Ready-to-send wire shape for the signalling handshake. */
  deviceInfo: DeviceInfo;
  /** False until localStorage has been read, so the UI can avoid a flash. */
  hydrated: boolean;
}

const SettingsContext = React.createContext<SettingsContextValue | null>(null);

const SSR_DEVICE: DetectedDevice = {
  name: 'This device',
  kind: 'unknown',
  platform: 'Unknown',
  browser: 'Browser',
  model: null,
};

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  // Start from defaults on both server and first client render — reading
  // localStorage during render would produce a hydration mismatch.
  const [settings, setSettings] = React.useState<Settings>(DEFAULT_SETTINGS);
  const [detected, setDetected] = React.useState<DetectedDevice>(SSR_DEVICE);
  const [hydrated, setHydrated] = React.useState(false);

  React.useEffect(() => {
    setSettings(settingsStore.read());
    setDetected(detectDevice());
    setHydrated(true);

    return settingsStore.subscribe(setSettings);
  }, []);

  const update = React.useCallback((patch: Partial<Settings>) => {
    setSettings((current) => {
      const next = { ...current, ...patch };
      settingsStore.write(next);
      return next;
    });
  }, []);

  const reset = React.useCallback(() => {
    settingsStore.clear();
    setSettings(DEFAULT_SETTINGS);
  }, []);

  const deviceName = settings.deviceName.trim() || detected.name;

  const deviceInfo = React.useMemo(
    () => toDeviceInfo(detected, settings.deviceName),
    [detected, settings.deviceName],
  );

  const value = React.useMemo(
    () => ({ settings, update, reset, detected, deviceName, deviceInfo, hydrated }),
    [settings, update, reset, detected, deviceName, deviceInfo, hydrated],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const context = React.useContext(SettingsContext);
  if (!context) throw new Error('useSettings must be used inside <SettingsProvider>');
  return context;
}
