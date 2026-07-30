'use client';

import * as React from 'react';
import { useSettings } from '@/contexts/settings-context';

export type NotificationPermissionState = 'unsupported' | 'default' | 'granted' | 'denied';

/**
 * Desktop notifications for transfer events.
 *
 * The whole point of this app is that you start a transfer and then look at
 * your other device, so the tab is usually in the background when something
 * finishes. Notifications are suppressed while the tab is actually visible —
 * a toast is already on screen and a duplicate OS banner is just noise.
 */
export function useNotifications() {
  const { settings } = useSettings();
  const [permission, setPermission] = React.useState<NotificationPermissionState>('unsupported');

  React.useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPermission('unsupported');
      return;
    }
    setPermission(Notification.permission as NotificationPermissionState);
  }, []);

  const request = React.useCallback(async (): Promise<NotificationPermissionState> => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';

    try {
      const result = await Notification.requestPermission();
      setPermission(result as NotificationPermissionState);
      return result as NotificationPermissionState;
    } catch {
      return 'denied';
    }
  }, []);

  const notify = React.useCallback(
    async (title: string, body: string): Promise<void> => {
      if (!settings.notifications) return;
      if (typeof window === 'undefined' || !('Notification' in window)) return;
      if (Notification.permission !== 'granted') return;
      if (document.visibilityState === 'visible') return;

      try {
        // `tag` collapses repeats, so a five-file batch does not stack five banners.
        new Notification(title, { body, tag: 'dropbridge-transfer', icon: '/icon.svg' });
      } catch {
        // Some Android browsers only allow notifications through a service
        // worker and throw on the constructor. Nothing actionable for the user.
      }
    },
    [settings.notifications],
  );

  return { permission, request, notify, supported: permission !== 'unsupported' };
}
