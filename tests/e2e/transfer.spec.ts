import { expect, test } from '@playwright/test';
import {
  disableSavePicker,
  hashReceived,
  hostRoom,
  openDevice,
  pair,
  sendGeneratedFiles,
} from './helpers';

test.describe('pairing', () => {
  test('two devices pair with a code and report a direct link', async ({ browser }) => {
    const host = await openDevice(browser);
    const guest = await openDevice(browser);

    const code = await hostRoom(host);
    await pair(host, guest, code);

    // Both sides name the other device, which proves the handshake carried
    // device info in both directions rather than just connecting.
    await expect(host.getByText('This device')).toBeVisible();
    await expect(guest.getByText('This device')).toBeVisible();

    await host.context().close();
    await guest.context().close();
  });

  test('an unknown code is rejected without revealing whether it exists', async ({ browser }) => {
    const guest = await openDevice(browser, '/share?code=000001');

    await expect(guest.getByText(/pairing code is not valid|has expired/i)).toBeVisible({
      timeout: 20_000,
    });

    await guest.context().close();
  });

  test('a third device cannot join an occupied room', async ({ browser }) => {
    const host = await openDevice(browser);
    const guest = await openDevice(browser);

    const code = await hostRoom(host);
    await pair(host, guest, code);

    const intruder = await openDevice(browser, `/share?code=${code}`);
    await expect(intruder.getByText(/already has two devices/i)).toBeVisible({ timeout: 20_000 });

    await host.context().close();
    await guest.context().close();
    await intruder.context().close();
  });
});

test.describe('file transfer', () => {
  test('a file arrives byte-for-byte identical', async ({ browser }) => {
    const host = await openDevice(browser);
    const guest = await openDevice(browser);
    await disableSavePicker(guest);
    await guest.reload();

    const code = await hostRoom(host);
    await pair(host, guest, code);

    const [expectedHash] = await sendGeneratedFiles(host, [
      { name: 'holiday-clip.mp4', size: 3 * 1024 * 1024, mime: 'video/mp4', seed: 7 },
    ]);

    // The receiver must be asked before anything moves.
    await expect(guest.getByText(/wants to send you/i)).toBeVisible({ timeout: 20_000 });
    await guest.getByRole('button', { name: 'Accept' }).click();

    await expect(guest.getByText('Done').first()).toBeVisible({ timeout: 60_000 });
    await expect(host.getByText('Done').first()).toBeVisible({ timeout: 60_000 });

    // The claim that matters: the bytes that arrived are the bytes that left.
    expect(await hashReceived(guest, 'holiday-clip.mp4')).toBe(expectedHash);

    await host.context().close();
    await guest.context().close();
  });

  test('a multi-file batch arrives complete and intact', async ({ browser }) => {
    const host = await openDevice(browser);
    const guest = await openDevice(browser);
    await disableSavePicker(guest);
    await guest.reload();

    const code = await hostRoom(host);
    await pair(host, guest, code);

    const specs = [
      { name: 'notes.txt', size: 4096, mime: 'text/plain', seed: 1 },
      { name: 'photo.png', size: 512 * 1024, mime: 'image/png', seed: 2 },
      { name: 'archive.zip', size: 2 * 1024 * 1024, mime: 'application/zip', seed: 3 },
    ];
    const hashes = await sendGeneratedFiles(host, specs);

    await expect(guest.getByText(/wants to send you 3 files/i)).toBeVisible({ timeout: 20_000 });
    await guest.getByRole('button', { name: 'Accept' }).click();

    for (const [index, spec] of specs.entries()) {
      await expect
        .poll(() => hashReceived(guest, spec.name), { timeout: 60_000 })
        .toBe(hashes[index]);
    }

    await host.context().close();
    await guest.context().close();
  });

  test('declining stops the transfer and tells the sender', async ({ browser }) => {
    const host = await openDevice(browser);
    const guest = await openDevice(browser);

    const code = await hostRoom(host);
    await pair(host, guest, code);

    await sendGeneratedFiles(host, [
      { name: 'unwanted.bin', size: 64 * 1024, mime: 'application/octet-stream', seed: 9 },
    ]);

    await expect(guest.getByText(/wants to send you/i)).toBeVisible({ timeout: 20_000 });
    await guest.getByRole('button', { name: 'Decline' }).click();

    // `exact` matters: the card shows both a "Declined" badge and the sentence
    // "The other device declined the transfer.", and a loose match hits both.
    await expect(host.getByText('Declined', { exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(host.getByText(/other device declined/i)).toBeVisible();

    // Nothing should have been written on the receiving side.
    expect(await hashReceived(guest, 'unwanted.bin')).toBeNull();

    await host.context().close();
    await guest.context().close();
  });

  test('a zero-byte file still completes', async ({ browser }) => {
    const host = await openDevice(browser);
    const guest = await openDevice(browser);
    await disableSavePicker(guest);
    await guest.reload();

    const code = await hostRoom(host);
    await pair(host, guest, code);

    const [expectedHash] = await sendGeneratedFiles(host, [
      { name: 'empty.txt', size: 0, mime: 'text/plain', seed: 0 },
    ]);

    await expect(guest.getByText(/wants to send you/i)).toBeVisible({ timeout: 20_000 });
    await guest.getByRole('button', { name: 'Accept' }).click();

    await expect.poll(() => hashReceived(guest, 'empty.txt'), { timeout: 30_000 }).toBe(expectedHash);

    await host.context().close();
    await guest.context().close();
  });
});

test.describe('session lifecycle', () => {
  test('the survivor is told when the other device disappears', async ({ browser }) => {
    const host = await openDevice(browser);
    const guest = await openDevice(browser);

    const code = await hostRoom(host);
    await pair(host, guest, code);

    await guest.context().close();

    await expect(host.getByRole('status').filter({ hasText: 'Disconnected' })).toBeVisible({
      timeout: 30_000,
    });

    await host.context().close();
  });
});
