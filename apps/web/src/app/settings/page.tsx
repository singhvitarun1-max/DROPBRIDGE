import type { Metadata } from 'next';
import { SettingsClient } from './settings-client';

export const metadata: Metadata = {
  title: 'Settings',
  description: 'Device name, theme, notifications, storage and TURN configuration.',
};

export default function SettingsPage() {
  return <SettingsClient />;
}
