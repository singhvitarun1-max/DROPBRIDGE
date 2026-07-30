/**
 * The ambient gradient behind every page.
 *
 * Pure CSS and `aria-hidden` — no canvas, no JS loop. It sits behind a
 * `pointer-events-none` layer so it never intercepts a file drop, and it stops
 * animating entirely under `prefers-reduced-motion` via the global rule in
 * globals.css.
 */
export function AuroraBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      style={{ opacity: 'var(--aurora-opacity)' }}
    >
      <div
        className="absolute -left-[10%] -top-[15%] size-[55vmax] animate-aurora rounded-full blur-[100px]"
        style={{ background: 'radial-gradient(circle, var(--aurora-1) 0%, transparent 68%)' }}
      />
      <div
        className="absolute -right-[12%] top-[8%] size-[48vmax] animate-aurora rounded-full blur-[110px]"
        style={{
          background: 'radial-gradient(circle, var(--aurora-2) 0%, transparent 68%)',
          animationDelay: '-7s',
        }}
      />
      <div
        className="absolute bottom-[-18%] left-[22%] size-[52vmax] animate-aurora rounded-full blur-[120px]"
        style={{
          background: 'radial-gradient(circle, var(--aurora-3) 0%, transparent 68%)',
          animationDelay: '-14s',
        }}
      />

      {/* Fine grain over the gradients — without it the large blurred areas
          band visibly on 8-bit displays. */}
      <div
        className="absolute inset-0 opacity-[0.18] mix-blend-overlay"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />
    </div>
  );
}
