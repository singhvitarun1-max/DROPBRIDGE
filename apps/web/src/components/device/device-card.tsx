'use client';

import { motion } from 'framer-motion';
import type { DeviceInfo } from '@dropbridge/protocol';
import { cn } from '@/lib/utils';
import { deviceIcon } from './device-icon';

interface DeviceCardProps {
  device: DeviceInfo;
  /** Renders the "you" styling and label. */
  isSelf?: boolean;
  /** Pulses the ring while a connection is still being negotiated. */
  pending?: boolean;
  className?: string;
}

export function DeviceCard({ device, isSelf = false, pending = false, className }: DeviceCardProps) {
  const Icon = deviceIcon(device.kind, device.platform);

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: 'spring', stiffness: 320, damping: 26 }}
      className={cn('flex flex-col items-center gap-2.5 text-center', className)}
    >
      <div className="relative">
        {pending && (
          <span
            className="absolute inset-0 animate-pulse-ring rounded-2xl bg-[var(--primary)]/30"
            aria-hidden="true"
          />
        )}
        <div
          className={cn(
            'glass relative grid size-16 place-items-center rounded-2xl sm:size-20',
            isSelf ? 'text-muted-foreground' : 'text-primary',
          )}
        >
          <Icon className="size-7 sm:size-8" aria-hidden="true" />
        </div>
      </div>

      <div className="min-w-0">
        <p className="max-w-[9rem] truncate text-sm font-medium" title={device.name}>
          {device.name}
        </p>
        <p className="text-xs text-muted-foreground">
          {isSelf ? 'This device' : `${device.platform} · ${device.browser}`}
        </p>
      </div>
    </motion.div>
  );
}
