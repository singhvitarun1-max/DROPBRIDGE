import { z } from 'zod';
import { LocalStore } from './local-store';

export const LANGUAGES = [
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'हिन्दी' },
  { value: 'es', label: 'Español' },
  { value: 'de', label: 'Deutsch' },
  { value: 'fr', label: 'Français' },
] as const;

export const settingsSchema = z.object({
  /** Empty means "use the detected name". */
  deviceName: z.string().max(64).default(''),

  /** Skip the Accept dialog for incoming transfers. Off by default, on purpose. */
  autoAccept: z.boolean().default(false),

  /** Save straight to the downloads folder instead of showing a Save button. */
  autoDownload: z.boolean().default(true),

  notifications: z.boolean().default(true),
  sounds: z.boolean().default(false),

  language: z.string().default('en'),

  /** Overrides the build-time TURN configuration when set. */
  turnUrl: z.string().max(200).default(''),
  turnUsername: z.string().max(120).default(''),
  turnCredential: z.string().max(200).default(''),

  /** Lets a user force P2P-only even when the server offers relay. */
  allowRelayFallback: z.boolean().default(true),
});

export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = settingsSchema.parse({});

export const settingsStore = new LocalStore<Settings>(
  'dropbridge:settings:v1',
  settingsSchema,
  DEFAULT_SETTINGS,
);
