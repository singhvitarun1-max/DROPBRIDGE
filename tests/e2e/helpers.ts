import { expect, type Browser, type Page } from '@playwright/test';

/** Opens an isolated context so the two pages behave like two devices. */
export async function openDevice(browser: Browser, path = '/share'): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(path);
  return page;
}

/** Creates a room on `host` and returns the six-digit code. */
export async function hostRoom(host: Page): Promise<string> {
  await expect(host.getByRole('heading', { name: 'Pair your devices' })).toBeVisible();

  // Gated on `ready`, so it stays disabled until the socket is actually up.
  const showCode = host.getByRole('button', { name: /Show a code/ });
  await expect(showCode).toBeEnabled();
  await showCode.click();

  await expect(host.getByText(/Open DropBridge on your other device/)).toBeVisible();

  // Digits are rendered as individual tiles; the group's aria-label carries
  // the whole code, which is the only place it exists as one string.
  const group = host.locator('[role="group"][aria-label^="Pairing code"]');
  await expect(group).toBeVisible();

  const label = await group.getAttribute('aria-label');
  const code = label?.replace(/\D/g, '') ?? '';
  expect(code).toMatch(/^\d{6}$/);
  return code;
}

/** Joins from `guest` and waits for both sides to report a live link. */
export async function pair(host: Page, guest: Page, code: string): Promise<void> {
  await guest.goto(`/share?code=${code}`);

  await expect(host.getByRole('status').filter({ hasText: 'Connected' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(guest.getByRole('status').filter({ hasText: 'Connected' })).toBeVisible({
    timeout: 30_000,
  });

  await expect(host.getByText('Drag files here')).toBeVisible();
  await expect(guest.getByText('Drag files here')).toBeVisible();
}

export interface SeededFile {
  name: string;
  size: number;
  mime: string;
  seed: number;
}

/**
 * Builds files in the page and pushes them through the real file input.
 *
 * Playwright's `setInputFiles` would need fixtures on disk; generating the
 * bytes in-page keeps a multi-GB case possible and makes the content
 * deterministic, so the receiver's hash can be checked against it.
 */
export async function sendGeneratedFiles(page: Page, specs: SeededFile[]): Promise<string[]> {
  return page.evaluate(async (files) => {
    const transfer = new DataTransfer();
    const hashes: string[] = [];

    for (const spec of files) {
      const bytes = new Uint8Array(spec.size);
      for (let i = 0; i < spec.size; i += 1) bytes[i] = (i * 31 + spec.seed) % 256;

      const digest = await crypto.subtle.digest('SHA-256', bytes);
      hashes.push(
        Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join(''),
      );

      transfer.items.add(new File([bytes], spec.name, { type: spec.mime }));
    }

    const input = document.querySelector<HTMLInputElement>(
      'input[aria-label="Choose files to send"]',
    );
    if (!input) throw new Error('File input not found');

    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));

    return hashes;
  }, specs);
}

/** Hashes what the receiver actually wrote, read back through its download link. */
export async function hashReceived(page: Page, fileName: string): Promise<string | null> {
  return page.evaluate(async (name) => {
    const link = document.querySelector<HTMLAnchorElement>(`a[download="${CSS.escape(name)}"]`);
    if (!link) return null;

    const buffer = await (await fetch(link.href)).blob().then((b) => b.arrayBuffer());
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }, fileName);
}

/**
 * Removes the File System Access picker so the receiver falls back to OPFS.
 *
 * The native save dialog cannot be driven from a test, and this is genuinely
 * the code path Android Chrome and Safari take anyway.
 */
export async function disableSavePicker(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, 'showSaveFilePicker');
  });
}
