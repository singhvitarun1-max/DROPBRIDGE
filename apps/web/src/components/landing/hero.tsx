'use client';

import Link from 'next/link';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Laptop, Smartphone, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';

const fadeUp = {
  hidden: { opacity: 0, y: 20 },
  show: { opacity: 1, y: 0 },
};

export function Hero() {
  const reduceMotion = useReducedMotion();

  // Framer respects the OS preference on its own for transitions, but the
  // staggered reveal has to be collapsed explicitly or content still slides in.
  const transition = reduceMotion
    ? { duration: 0 }
    : { duration: 0.6, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <section className="relative mx-auto max-w-6xl px-4 pb-20 pt-16 sm:px-6 sm:pt-24">
      <motion.div
        initial="hidden"
        animate="show"
        transition={{ staggerChildren: reduceMotion ? 0 : 0.09 }}
        className="mx-auto max-w-3xl text-center"
      >
        <motion.div variants={fadeUp} transition={transition}>
          <span className="glass-subtle inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium text-muted-foreground">
            <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
            Peer-to-peer, straight from your browser
          </span>
        </motion.div>

        <motion.h1
          variants={fadeUp}
          transition={transition}
          className="mt-6 text-balance text-4xl font-semibold leading-[1.08] tracking-tight sm:text-6xl"
        >
          Transfer files instantly between{' '}
          <span className="gradient-text">your devices</span>
        </motion.h1>

        <motion.p
          variants={fadeUp}
          transition={transition}
          className="mx-auto mt-6 max-w-xl text-pretty text-lg text-muted-foreground sm:text-xl"
        >
          No cables. No login. No limits.
        </motion.p>

        <motion.div
          variants={fadeUp}
          transition={transition}
          className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row"
        >
          <Button asChild size="xl" className="w-full sm:w-auto">
            <Link href="/share">
              Start sharing
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
          <Button asChild size="xl" variant="glass" className="w-full sm:w-auto">
            <Link href="#how-it-works">See how it works</Link>
          </Button>
        </motion.div>
      </motion.div>

      <DeviceBridge reduceMotion={Boolean(reduceMotion)} />
    </section>
  );
}

/**
 * Decorative illustration: a phone and a laptop with a packet travelling
 * between them. Marked aria-hidden — it repeats what the headline already says,
 * so announcing it would only add noise.
 */
function DeviceBridge({ reduceMotion }: { reduceMotion: boolean }) {
  return (
    <motion.div
      aria-hidden="true"
      initial={{ opacity: 0, y: 28 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: reduceMotion ? 0 : 0.45, duration: reduceMotion ? 0 : 0.8 }}
      className="mx-auto mt-20 flex max-w-2xl items-center justify-center gap-4 sm:gap-10"
    >
      <DeviceTile Icon={Smartphone} label="Galaxy S24" />

      <div className="relative h-px flex-1 bg-gradient-to-r from-transparent via-[var(--primary)] to-transparent">
        {!reduceMotion && (
          <motion.span
            className="absolute -top-[3px] size-1.5 rounded-full bg-[var(--primary)] shadow-[0_0_12px_var(--primary)]"
            animate={{ left: ['0%', '100%'] }}
            transition={{ duration: 2.4, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }}
          />
        )}
      </div>

      <DeviceTile Icon={Laptop} label="MacBook Pro" />
    </motion.div>
  );
}

function DeviceTile({ Icon, label }: { Icon: React.ElementType; label: string }) {
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="glass grid size-20 place-items-center rounded-2xl sm:size-24">
        <Icon className="size-8 text-primary sm:size-10" />
      </div>
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
    </div>
  );
}
