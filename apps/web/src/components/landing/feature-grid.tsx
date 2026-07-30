'use client';

import { motion, useReducedMotion } from 'framer-motion';
import {
  Gauge,
  Infinity as InfinityIcon,
  QrCode,
  ShieldCheck,
  Smartphone,
  UserX,
  type LucideIcon,
} from 'lucide-react';

/**
 * Icons are resolved here, inside the client boundary.
 *
 * A Server Component cannot pass a component reference as a prop — React has to
 * serialise props across the boundary and a function has no wire form. So the
 * page passes an icon *name* and this map turns it back into a component.
 */
const ICONS = {
  'shield-check': ShieldCheck,
  'user-x': UserX,
  infinity: InfinityIcon,
  'qr-code': QrCode,
  smartphone: Smartphone,
  gauge: Gauge,
} satisfies Record<string, LucideIcon>;

export type FeatureIcon = keyof typeof ICONS;

export interface Feature {
  icon: FeatureIcon;
  title: string;
  body: string;
}

export function FeatureGrid({ features }: { features: Feature[] }) {
  const reduceMotion = useReducedMotion();

  return (
    <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6" aria-labelledby="features-heading">
      <h2 id="features-heading" className="sr-only">
        Features
      </h2>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {features.map(({ icon, title, body }, index) => {
          const Icon = ICONS[icon];
          return (
            <motion.article
              key={title}
              initial={reduceMotion ? false : { opacity: 0, y: 22 }}
              whileInView={{ opacity: 1, y: 0 }}
              // `once` matters: re-animating on every scroll pass is exactly the
              // kind of thing that makes a page feel cheap.
              viewport={{ once: true, margin: '-60px' }}
              transition={{
                duration: reduceMotion ? 0 : 0.5,
                delay: reduceMotion ? 0 : Math.min(index * 0.06, 0.3),
                ease: [0.22, 1, 0.36, 1],
              }}
              className="glass group rounded-2xl p-6 transition-transform duration-300 hover:-translate-y-1"
            >
              <div className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary transition-colors group-hover:bg-primary/15">
                <Icon className="size-5" aria-hidden="true" />
              </div>
              <h3 className="mt-4 text-base font-semibold tracking-tight">{title}</h3>
              <p className="mt-2 text-pretty text-sm leading-relaxed text-muted-foreground">
                {body}
              </p>
            </motion.article>
          );
        })}
      </div>
    </section>
  );
}
