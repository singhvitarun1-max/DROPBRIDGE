'use client';

import { motion, useReducedMotion } from 'framer-motion';

const STEPS = [
  {
    step: '01',
    title: 'Open DropBridge on both devices',
    body: 'One device shows a six-digit code and a QR code. Nothing to install, nothing to sign up for.',
  },
  {
    step: '02',
    title: 'Scan or type to pair',
    body: 'Point the phone camera at the QR code, or type the six digits. The devices find each other in seconds.',
  },
  {
    step: '03',
    title: 'Drop your files',
    body: 'Drag files in, pick a folder, or tap to browse. The other device is asked to accept before anything moves.',
  },
  {
    step: '04',
    title: 'Done',
    body: 'Files stream directly between the two devices and save straight to disk. Close the tab and the link is gone.',
  },
] as const;

export function HowItWorks() {
  const reduceMotion = useReducedMotion();

  return (
    <section
      id="how-it-works"
      className="mx-auto max-w-6xl scroll-mt-24 px-4 py-20 sm:px-6"
      aria-labelledby="how-heading"
    >
      <div className="mx-auto max-w-2xl text-center">
        <h2
          id="how-heading"
          className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl"
        >
          Four steps, about ten seconds
        </h2>
        <p className="mt-4 text-pretty text-base text-muted-foreground">
          The whole flow is designed so you never have to think about networks, accounts or cables.
        </p>
      </div>

      <ol className="mt-14 grid gap-4 sm:grid-cols-2">
        {STEPS.map(({ step, title, body }, index) => (
          <motion.li
            key={step}
            initial={reduceMotion ? false : { opacity: 0, y: 22 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{
              duration: reduceMotion ? 0 : 0.5,
              delay: reduceMotion ? 0 : index * 0.08,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="glass relative flex gap-5 rounded-2xl p-6"
          >
            <span
              className="gradient-text shrink-0 text-3xl font-semibold tabular"
              aria-hidden="true"
            >
              {step}
            </span>
            <div>
              <h3 className="text-base font-semibold tracking-tight">{title}</h3>
              <p className="mt-1.5 text-pretty text-sm leading-relaxed text-muted-foreground">
                {body}
              </p>
            </div>
          </motion.li>
        ))}
      </ol>
    </section>
  );
}
