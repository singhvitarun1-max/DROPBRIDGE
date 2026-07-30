'use client';

import * as React from 'react';
import { useTheme } from 'next-themes';
import { AlertTriangle, Bell, Check, HardDrive, RotateCcw, Server } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { useSettings } from '@/contexts/settings-context';
import { useNotifications } from '@/hooks/use-notifications';
import { LANGUAGES } from '@/services/storage/settings';
import { bestAvailableSink, purgeOpfsScratch } from '@/services/storage/sinks';
import { env } from '@/lib/env';
import type { SinkKind } from '@/types/transfer';

const SINK_COPY: Record<SinkKind, { label: string; detail: string; variant: 'success' | 'default' | 'warning' }> = {
  fsa: {
    label: 'Streams to disk',
    detail:
      'This browser can write incoming files straight to a location you choose, with no size limit.',
    variant: 'success',
  },
  opfs: {
    label: 'Private storage',
    detail:
      'Incoming files are written to private browser storage first, then offered as a download. Large files are fine, bounded by your storage quota.',
    variant: 'default',
  },
  memory: {
    label: 'In memory',
    detail:
      'This browser can only hold incoming files in memory, so transfers above about 1 GB may fail. A desktop Chrome or Edge window can stream straight to disk.',
    variant: 'warning',
  },
};

export function SettingsClient() {
  const { settings, update, reset, detected, deviceName, hydrated } = useSettings();
  const { theme, setTheme } = useTheme();
  const { permission, request, supported } = useNotifications();
  const { toast } = useToast();

  const [sink, setSink] = React.useState<SinkKind>('memory');
  React.useEffect(() => setSink(bestAvailableSink()), []);

  if (!hydrated) return <SettingsSkeleton />;

  const sinkCopy = SINK_COPY[sink];

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-24 pt-10 sm:px-6">
      <header className="mb-8">
        <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">Settings</h1>
        <p className="mt-2 text-pretty text-sm text-muted-foreground">
          Everything here is stored on this device only.
        </p>
      </header>

      <div className="flex flex-col gap-4">
        {/* -------------------------------------------------- Device */}
        <Section title="This device" description="How you appear to the other device.">
          <Field
            htmlFor="device-name"
            label="Device name"
            hint={
              settings.deviceName.trim()
                ? `Detected as "${detected.name}".`
                : 'Detected automatically. Type a name to override it.'
            }
          >
            <Input
              id="device-name"
              value={settings.deviceName}
              placeholder={detected.name}
              maxLength={64}
              onChange={(event) => update({ deviceName: event.target.value })}
            />
          </Field>

          <p className="text-xs text-muted-foreground">
            Shown to the other device as{' '}
            <span className="font-medium text-foreground">{deviceName}</span>
          </p>
        </Section>

        {/* -------------------------------------------------- Appearance */}
        <Section title="Appearance" description="Follows your system by default.">
          <Field htmlFor="theme" label="Theme">
            <Select value={theme ?? 'system'} onValueChange={setTheme}>
              <SelectTrigger id="theme">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="light">Light</SelectItem>
                <SelectItem value="dark">Dark</SelectItem>
                <SelectItem value="system">System</SelectItem>
              </SelectContent>
            </Select>
          </Field>

          <Field htmlFor="language" label="Language">
            <Select
              value={settings.language}
              onValueChange={(language) => update({ language })}
            >
              <SelectTrigger id="language">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LANGUAGES.map((language) => (
                  <SelectItem key={language.value} value={language.value}>
                    {language.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </Section>

        {/* -------------------------------------------------- Transfers */}
        <Section title="Transfers" description="What happens when a file arrives.">
          <Toggle
            id="auto-accept"
            label="Accept automatically"
            hint="Skip the accept prompt for incoming files. Only enable this if you trust every device you pair with."
            checked={settings.autoAccept}
            onChange={(autoAccept) => update({ autoAccept })}
          />

          <Toggle
            id="auto-download"
            label="Choose where to save"
            hint="Ask for a save location when a transfer is accepted, where the browser supports it. Turn off to save to private storage and download afterwards."
            checked={settings.autoDownload}
            onChange={(autoDownload) => update({ autoDownload })}
          />

          <div className="rounded-xl bg-[var(--muted)]/60 p-3.5">
            <div className="flex items-start gap-3">
              <HardDrive className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  Storage on this browser
                  <Badge variant={sinkCopy.variant}>{sinkCopy.label}</Badge>
                </p>
                <p className="mt-1 text-pretty text-xs leading-relaxed text-muted-foreground">
                  {sinkCopy.detail}
                </p>
              </div>
            </div>
          </div>
        </Section>

        {/* -------------------------------------------------- Notifications */}
        <Section title="Notifications" description="Told when a transfer finishes while this tab is in the background.">
          <Toggle
            id="notifications"
            label="Desktop notifications"
            hint="Only shown when this tab is not the one you are looking at."
            checked={settings.notifications}
            onChange={(next) => update({ notifications: next })}
            disabled={!supported}
          />

          {supported && settings.notifications && permission !== 'granted' && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl bg-[var(--warning)]/12 p-3.5">
              <Bell className="size-4 shrink-0 text-[var(--warning)]" aria-hidden="true" />
              <p className="min-w-0 flex-1 text-xs text-pretty text-[var(--warning)]">
                {permission === 'denied'
                  ? 'Notifications are blocked for this site. You can re-enable them in your browser settings.'
                  : 'Your browser has not granted permission yet.'}
              </p>
              {permission !== 'denied' && (
                <Button
                  size="sm"
                  variant="glass"
                  onClick={() => {
                    void request().then((result) => {
                      if (result === 'granted') {
                        toast({ title: 'Notifications enabled', variant: 'success' });
                      }
                    });
                  }}
                >
                  Allow
                </Button>
              )}
            </div>
          )}

          {supported && permission === 'granted' && settings.notifications && (
            <p className="flex items-center gap-1.5 text-xs text-[var(--success)]">
              <Check className="size-3.5" aria-hidden="true" />
              Permission granted
            </p>
          )}

          {!supported && (
            <p className="text-xs text-muted-foreground">
              This browser does not support notifications.
            </p>
          )}
        </Section>

        {/* -------------------------------------------------- Network */}
        <Section
          title="Network"
          description="Only needed when a direct connection cannot be established."
        >
          <Field
            htmlFor="turn-url"
            label="TURN server URL"
            hint={
              env.turnUrl
                ? 'Overrides the server configured for this deployment.'
                : 'No TURN server is configured. Add one to make transfers work on restrictive networks.'
            }
          >
            <Input
              id="turn-url"
              value={settings.turnUrl}
              placeholder="turn:turn.example.com:3478"
              spellCheck={false}
              autoCapitalize="none"
              onChange={(event) => update({ turnUrl: event.target.value })}
            />
          </Field>

          {settings.turnUrl.trim() && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field htmlFor="turn-user" label="Username">
                <Input
                  id="turn-user"
                  value={settings.turnUsername}
                  spellCheck={false}
                  autoCapitalize="none"
                  onChange={(event) => update({ turnUsername: event.target.value })}
                />
              </Field>
              <Field htmlFor="turn-cred" label="Credential">
                <Input
                  id="turn-cred"
                  type="password"
                  value={settings.turnCredential}
                  onChange={(event) => update({ turnCredential: event.target.value })}
                />
              </Field>
            </div>
          )}

          <Toggle
            id="relay-fallback"
            label="Allow server relay as a last resort"
            hint="If a direct connection and TURN both fail, pass chunks through the DropBridge server. Nothing is stored, but on this path the bytes are not end-to-end encrypted. Turn off to keep transfers strictly peer-to-peer."
            checked={settings.allowRelayFallback}
            onChange={(allowRelayFallback) => update({ allowRelayFallback })}
            disabled={!env.relayFallbackEnabled}
          />

          {!env.relayFallbackEnabled && (
            <p className="flex items-start gap-2 text-xs text-muted-foreground">
              <Server className="mt-px size-3.5 shrink-0" aria-hidden="true" />
              Relay fallback is disabled for this deployment.
            </p>
          )}
        </Section>

        {/* -------------------------------------------------- Danger zone */}
        <Section title="Reset" description="Clear what DropBridge has stored on this device.">
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <Button
              variant="outline"
              className="gap-2"
              onClick={() => {
                void purgeOpfsScratch().then(() =>
                  toast({ title: 'Leftover files cleared', variant: 'success' }),
                );
              }}
            >
              <HardDrive aria-hidden="true" />
              Clear leftover files
            </Button>
            <Button
              variant="outline"
              className="gap-2"
              onClick={() => {
                reset();
                toast({ title: 'Settings reset to defaults', variant: 'success' });
              }}
            >
              <RotateCcw aria-hidden="true" />
              Reset settings
            </Button>
          </div>
          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden="true" />
            Leftover files are partial transfers that were interrupted before finishing.
          </p>
        </Section>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Layout primitives                                                          */
/* -------------------------------------------------------------------------- */

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="glass rounded-2xl p-5 sm:p-6">
      <h2 className="text-base font-semibold tracking-tight">{title}</h2>
      <p className="mt-1 text-pretty text-xs text-muted-foreground">{description}</p>
      <div className="mt-5 flex flex-col gap-4">{children}</div>
    </section>
  );
}

function Field({
  htmlFor,
  label,
  hint,
  children,
}: {
  htmlFor: string;
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  const hintId = hint ? `${htmlFor}-hint` : undefined;
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={htmlFor}>{label}</Label>
      {/* aria-describedby is applied by cloning so the hint is announced with
          the control rather than read as loose text after it. */}
      {React.isValidElement(children)
        ? React.cloneElement(children as React.ReactElement<{ 'aria-describedby'?: string }>, {
            'aria-describedby': hintId,
          })
        : children}
      {hint && (
        <p id={hintId} className="text-pretty text-xs text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}

function Toggle({
  id,
  label,
  hint,
  checked,
  onChange,
  disabled = false,
}: {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  const hintId = `${id}-hint`;
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <Label htmlFor={id} className="cursor-pointer">
          {label}
        </Label>
        <p id={hintId} className="mt-1 text-pretty text-xs leading-relaxed text-muted-foreground">
          {hint}
        </p>
      </div>
      <Switch
        id={id}
        checked={checked}
        disabled={disabled}
        aria-describedby={hintId}
        onCheckedChange={onChange}
      />
    </div>
  );
}

function SettingsSkeleton() {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-24 pt-10 sm:px-6">
      <div className="mb-8 flex flex-col gap-3">
        <div className="h-9 w-40 animate-pulse rounded-xl bg-muted" />
        <div className="h-4 w-64 animate-pulse rounded-lg bg-muted" />
      </div>
      <div className="flex flex-col gap-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="glass h-40 animate-pulse rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
