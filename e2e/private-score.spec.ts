import { test, expect } from '@playwright/test';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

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
