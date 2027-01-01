import { test, expect } from '@playwright/test';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

test('private score articulation and slur propagate to linked parts and survive desktop export', async ({
  page,
}) => {
  test.skip(!process.env.MUSESCORE_SMOKE_SCORE, 'Optional local material; never included in CI.');
  const source = process.env.MUSESCORE_SMOKE_SCORE;
  if (!source) throw new Error('Missing source');
  const before = createHash('sha256')
    .update(await readFile(source))
    .digest('hex');
  const scratch = await mkdtemp(path.join(tmpdir(), 'musescore-web-notation-'));
  await page.addInitScript(() => {
    const NativeWorker = Worker;
    globalThis.Worker = class extends NativeWorker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        this.addEventListener('message', (event) => {
          const score = event.data?.result?.score ?? event.data?.result?.snapshot?.score;
          if (score?.notationSignature)
            (
              globalThis as typeof globalThis & {
                notationAudit?: { master: string; parts: string[] };
              }
            ).notationAudit = {
              master: score.notationSignature,
              parts: score.linkedPartSignatures,
            };
        });
      }
    };
  });
  const audit = () =>
    page.evaluate(
      () =>
        (globalThis as typeof globalThis & { notationAudit?: { master: string; parts: string[] } })
          .notationAudit,
    );
  page.on('dialog', (dialog) => void dialog.accept());
  try {
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Choose file', exact: true })).toBeEnabled();
    await page.getByLabel('Open local MuseScore file').setInputFiles(source);
    await page.getByRole('button', { name: 'Edit score', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('17 measures');
    const original = await audit();
    expect(original).toBeTruthy();
    expect(original?.parts).toHaveLength(1);
    const notes = page.locator('.event-list button').filter({ hasText: /^[A-G][♯♭]*-?\d+$/ });
    let selected = false;
    for (let index = 0; index < (await notes.count()); index++) {
      await notes.nth(index).click();
      await expect(page.getByRole('status')).not.toContainText('Working');
      if (
        await page.getByRole('button', { name: 'Toggle accent (Shift+V)', exact: true }).isEnabled()
      ) {
        selected = true;
        break;
      }
    }
    expect(selected).toBe(true);
    await page.keyboard.press('Shift+V');
    await expect(page.getByRole('status')).not.toContainText('Working');
    const accented = await audit();
    expect(accented?.master).not.toBe(original?.master);
    if (original?.parts.length) expect(accented?.parts).not.toEqual(original.parts);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(page.getByRole('status')).not.toContainText('Working');
    expect(await audit()).toEqual(original);
    await page.keyboard.press('s');
    await expect(page.getByRole('status')).not.toContainText('Working');
    await expect(page.getByText('1 starting slur', { exact: true })).toBeVisible();
    const slurred = await audit();
    expect(slurred?.master).not.toBe(original?.master);
    if (original?.parts.length) expect(slurred?.parts).not.toEqual(original.parts);
    const waiting = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download MSCZ', exact: true }).click();
    const output = path.join(scratch, 'notation.mscz');
    await (await waiting).saveAs(output);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await promisify(execFile)(
      process.env.MUSESCORE_DESKTOP ?? 'C:/Program Files/MuseScore 4/bin/MuseScore4.exe',
      ['-o', path.join(scratch, 'notation.mscx'), output],
      { windowsHide: true, timeout: 60000, maxBuffer: 1024 * 1024 },
    );
    expect((await stat(path.join(scratch, 'notation.mscx'))).size).toBeGreaterThan(0);
    expect(
      createHash('sha256')
        .update(await readFile(source))
        .digest('hex'),
    ).toBe(before);
  } finally {
    await rm(scratch, { recursive: true, force: true, maxRetries: 5 });
  }
});

test('private supplied score edits downloads and reopens in desktop MuseScore', async ({
  page,
}) => {
  test.skip(!process.env.MUSESCORE_SMOKE_SCORE, 'Optional local material; never included in CI.');
  const score = process.env.MUSESCORE_SMOKE_SCORE!;
  const fingerprint = async () =>
    createHash('sha256')
      .update(await readFile(score))
      .digest('hex');
  const before = await fingerprint();
  const scratch = await mkdtemp(path.join(tmpdir(), 'musescore-web-desktop-'));
  page.on('dialog', (dialog) => void dialog.accept());
  try {
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Choose file', exact: true })).toBeEnabled();
    await page.getByLabel('Open local MuseScore file').setInputFiles(score);
    await page.getByRole('button', { name: 'Edit score', exact: true }).click();
    await expect(page.getByRole('img')).toBeVisible();
    await expect(page.getByRole('status')).toContainText('17 measures');
    const notes = page.locator('.event-list button').filter({ hasText: /^[A-G][♯♭]*-?\d+$/ });
    let edited = false;
    for (let index = 0; index < (await notes.count()); index++) {
      await notes.nth(index).click();
      await expect(page.getByRole('status')).not.toContainText('Working');
      const shift = page.getByRole('button', { name: 'Shift pitch 1', exact: true });
      if (await shift.isEnabled()) {
        await shift.click();
        edited = true;
        break;
      }
    }
    expect(edited).toBe(true);
    await expect(page.getByRole('status')).not.toContainText('Working');
    await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeEnabled();
    const waiting = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download MSCZ', exact: true }).click();
    const download = await waiting;
    const output = path.join(scratch, 'edited.mscz');
    await download.saveAs(output);
    await expect(page.getByRole('alert')).toHaveCount(0);
    const desktop =
      process.env.MUSESCORE_DESKTOP ?? 'C:/Program Files/MuseScore 4/bin/MuseScore4.exe';
    await promisify(execFile)(desktop, ['-o', path.join(scratch, 'desktop.mscx'), output], {
      windowsHide: true,
      timeout: 60000,
      maxBuffer: 1024 * 1024,
    });
    expect((await stat(path.join(scratch, 'desktop.mscx'))).size).toBeGreaterThan(0);
    expect(await fingerprint()).toBe(before);
  } finally {
    await rm(scratch, { recursive: true, force: true, maxRetries: 5 });
  }
});
