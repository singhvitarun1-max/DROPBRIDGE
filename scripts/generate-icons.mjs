/**
 * Renders the app icon PNGs from a single SVG source.
 *
 * Run with: node scripts/generate-icons.mjs
 *
 * Kept as a script rather than a build step because icons change roughly
 * never, and a rasteriser in the hot path of every build earns nothing.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const here = dirname(fileURLToPath(import.meta.url));
const publicDir = resolve(here, '..', 'apps', 'web', 'public');

/** The logo, at a given canvas size, optionally inset for maskable icons. */
function logoSvg(size, insetRatio = 0) {
  const inset = size * insetRatio;
  const inner = size - inset * 2;
  const scale = inner / 32;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="${size}" y2="${size}" gradientUnits="userSpaceOnUse">
      <stop stop-color="#8b5cf6"/>
      <stop offset="1" stop-color="#4f46e5"/>
    </linearGradient>
  </defs>
  <rect width="${size}" height="${size}" fill="#4f46e5"/>
  <g transform="translate(${inset} ${inset}) scale(${scale})">
    <rect width="32" height="32" rx="9" fill="url(#g)"/>
    <path d="M9 20.5c0-4.5 3.1-7.5 7-7.5s7 3 7 7.5" stroke="#fff" stroke-width="2.1" stroke-linecap="round" fill="none"/>
    <circle cx="9" cy="21.5" r="2.6" fill="#fff"/>
    <circle cx="23" cy="21.5" r="2.6" fill="#fff"/>
    <path d="M16 6.5v5.2m0 0 2.1-2.1M16 11.7l-2.1-2.1" stroke="#fff" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
  </g>
</svg>`;
}

const targets = [
  { file: 'icon-192.png', size: 192, inset: 0 },
  { file: 'icon-512.png', size: 512, inset: 0 },
  // Android crops maskable icons to the launcher's shape. Only the middle 80%
  // is guaranteed visible, so the logo is inset by 10% on every side.
  { file: 'icon-maskable-512.png', size: 512, inset: 0.1 },
  // iOS ignores the manifest and looks for this specific file.
  { file: 'apple-icon.png', size: 180, inset: 0 },
];

await mkdir(publicDir, { recursive: true });

for (const { file, size, inset } of targets) {
  const png = await sharp(Buffer.from(logoSvg(size, inset))).png({ compressionLevel: 9 }).toBuffer();
  await writeFile(join(publicDir, file), png);
  console.log(`  ${file.padEnd(26)} ${size}x${size}  ${(png.length / 1024).toFixed(1)} KB`);
}

console.log('\nIcons written to apps/web/public');
