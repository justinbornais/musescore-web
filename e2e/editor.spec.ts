import { test, expect } from '@playwright/test';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';

test('native open edit history download and opt-in recovery', async ({ page, baseURL }) => {
  page.on('dialog', (dialog) => void dialog.accept());
  const foreign: string[] = [];
  page.on('request', (request) => {
    if (
      !request.url().startsWith('blob:') &&
      !request.url().startsWith('data:') &&
      new URL(request.url()).origin !== new URL(baseURL ?? 'http://127.0.0.1:4173').origin
    )
      foreign.push(request.url());
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Choose file', exact: true })).toBeEnabled();
  await page
    .getByLabel('Open local MuseScore file')
    .setInputFiles(path.resolve('tests/fixtures/authored/basic.mscx'));
  const sheet = page.getByRole('img', { name: 'Sheet music' });
  const edit = page.getByRole('button', { name: 'Edit score', exact: true });
  await expect(sheet).toBeVisible();
  await expect
    .poll(() => sheet.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);
  const renderedPage = await sheet.getAttribute('src');
  if (!renderedPage) throw new Error('The viewer has no rendered page URL');
  await expect(page.getByRole('complementary', { name: 'Score controls' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Download MSCZ', exact: true })).toHaveCount(0);
  await sheet.click();
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('.selection-overlay')).toHaveCount(0);
  await edit.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Events', exact: true })).toBeFocused();
  await expect(page.getByRole('img')).toHaveAttribute('src', renderedPage);
  await expect(page.getByRole('button', { name: 'C4', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'C4', exact: true }).click();
  await page.getByRole('button', { name: 'Shift pitch 1', exact: true }).click();
  await expect(page.getByRole('status')).not.toContainText('Working');
  await expect(page.getByRole('button', { name: /^(C♯4|D♭4)$/ })).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'C4', exact: true })).toBeVisible();
  await expect(page.getByRole('status')).not.toContainText('Working');
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(page.getByRole('button', { name: /^(C♯4|D♭4)$/ })).toBeVisible();
  await expect(page.getByRole('status')).not.toContainText('Working');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download MSCZ', exact: true }).click();
  expect((await download).suggestedFilename()).toMatch(/\.mscz$/);
  await expect(page.getByRole('status')).not.toContainText('Working');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByLabel('Keep a recovery copy on this device').check();
  await expect(page.getByRole('button', { name: 'Restore recovery', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Restore recovery', exact: true }).click();
  await expect(page.getByRole('status')).not.toContainText('Working');
  await expect(page.getByRole('status')).toContainText('Edits not downloaded');
  await page.getByRole('button', { name: 'Delete recovery', exact: true }).first().click();
  expect(foreign).toEqual([]);
});

test('viewer navigates pages and keeps the current page when editing starts', async ({ page }) => {
  const basic = await readFile('tests/fixtures/authored/basic.mscx', 'utf8');
  const twoPages = basic.replace(
    '<Measure><voice>',
    '<Measure><LayoutBreak><subtype>page</subtype></LayoutBreak><voice>',
  );
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Choose file', exact: true })).toBeEnabled();
  await page.getByLabel('Open local MuseScore file').setInputFiles({
    name: 'two-pages.mscx',
    mimeType: 'application/xml',
    buffer: Buffer.from(twoPages),
  });
  await expect(page.getByRole('navigation', { name: 'Score view', exact: true })).toContainText(
    'Page 1 of 2',
  );
  await page.getByRole('button', { name: 'Next page', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Score view', exact: true })).toContainText(
    'Page 2 of 2',
  );
  await page.getByRole('button', { name: 'Edit score', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Page and zoom', exact: true })).toContainText(
    'Page 2 of 2',
  );
});

test('written pitch respects transposition and native tonal spelling on export', async ({
  page,
}) => {
  page.on('dialog', (dialog) => void dialog.accept());
  const basic = await readFile('tests/fixtures/authored/basic.mscx', 'utf8');
  const transposing = basic
    .replace(
      '<instrumentId>keyboard.piano</instrumentId>',
      '<instrumentId>wind.reed.clarinet.bflat</instrumentId><transposeDiatonic>-1</transposeDiatonic><transposeChromatic>-2</transposeChromatic>',
    )
    .replace('<pitch>60</pitch><tpc>14</tpc>', '<pitch>58</pitch><tpc>12</tpc><tpc2>14</tpc2>');
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Choose file', exact: true })).toBeEnabled();
  await page.getByLabel('Open local MuseScore file').setInputFiles({
    name: 'transposing.mscx',
    mimeType: 'application/xml',
    buffer: Buffer.from(transposing),
  });
  await page.getByRole('button', { name: 'Edit score', exact: true }).click();
  await page.getByRole('button', { name: 'C4', exact: true }).click();
  await page.getByRole('combobox', { name: 'Step', exact: true }).selectOption('D');
  await page.getByRole('button', { name: 'Apply pitch', exact: true }).click();
  await expect(page.getByRole('button', { name: 'D4', exact: true })).toBeVisible();
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download MSCZ', exact: true }).click();
  const stream = await (await waiting).createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const entries = unzipSync(Buffer.concat(chunks));
  const name = Object.keys(entries).find((name) => !name.includes('/') && name.endsWith('.mscx'));
  expect(name).toBeTruthy();
  const xml = new TextDecoder().decode(entries[name!]);
  expect(xml).toMatch(/<pitch>60<\/pitch>/);
  expect(xml).toMatch(/<tpc>14<\/tpc>/);
  expect(xml).toMatch(/<tpc2>16<\/tpc2>/);
});

test('rhythm conflicts preserve sounding neighbours and native history', async ({ page }) => {
  page.on('dialog', (dialog) => void dialog.accept());
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Choose file', exact: true })).toBeEnabled();
  await page
    .getByLabel('Open local MuseScore file')
    .setInputFiles(path.resolve('tests/fixtures/authored/basic.mscx'));
  await page.getByRole('button', { name: 'Edit score', exact: true }).click();
  await page
    .getByRole('button', { name: /^Rest · staff/ })
    .first()
    .click();
  await page.getByRole('combobox', { name: 'Step', exact: true }).selectOption('D');
  await page.getByRole('button', { name: 'Replace rest with note', exact: true }).click();
  await expect(page.getByRole('button', { name: 'D4', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'C4', exact: true }).click();
  await page.getByRole('combobox', { name: 'Value', exact: true }).selectOption('2');
  await page.getByRole('button', { name: 'Apply duration', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('button', { name: 'C4', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'D4', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'D4', exact: true })).toHaveCount(0);
});

test('microtonal events expose protected controls and retain the original download', async ({
  page,
}) => {
  const basic = await readFile('tests/fixtures/authored/basic.mscx', 'utf8');
  const microtonal = Buffer.from(
    basic.replace('<pitch>60</pitch>', '<pitch>60</pitch><tuning>50</tuning>'),
  );
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Choose file', exact: true })).toBeEnabled();
  await page
    .getByLabel('Open local MuseScore file')
    .setInputFiles({ name: 'microtonal.mscx', mimeType: 'application/xml', buffer: microtonal });
  await page.getByRole('button', { name: 'Edit score', exact: true }).click();
  await page.getByRole('button', { name: 'C4', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Apply pitch', exact: true })).toBeDisabled();
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download original', exact: true }).click();
  const stream = await (await waiting).createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  expect(Buffer.concat(chunks).equals(microtonal)).toBe(true);
});

test('score hit testing switches measures and unapplied inspector changes are guarded', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Choose file', exact: true })).toBeEnabled();
  await page
    .getByLabel('Open local MuseScore file')
    .setInputFiles(path.resolve('tests/fixtures/authored/basic.mscx'));
  await page.getByRole('button', { name: 'Edit score', exact: true }).click();
  const measures = page.getByRole('combobox', { name: 'Measure', exact: true });
  await measures.selectOption({ label: '2' });
  await page
    .getByRole('button', { name: /^Rest · staff/ })
    .first()
    .click();
  const bounds = await page.locator('.selection-overlay').boundingBox();
  expect(bounds).toBeTruthy();
  await measures.selectOption({ label: '1' });
  await expect(page.getByRole('button', { name: 'C4', exact: true })).toBeVisible();
  await page.mouse.click(bounds!.x + bounds!.width / 2, bounds!.y + bounds!.height / 2);
  await expect(measures.locator('option:checked')).toHaveText('2');
  await measures.selectOption({ label: '1' });
  await page.getByRole('button', { name: 'C4', exact: true }).click();
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('unapplied');
  page.once('dialog', (dialog) => void dialog.dismiss());
  await measures.selectOption({ label: '2' });
  await expect(measures.locator('option:checked')).toHaveText('1');
  await expect(page.getByRole('textbox', { name: 'Text', exact: true })).toHaveValue('unapplied');
});

test('invalid replacement preserves the live score and keyboard selection remains usable', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Choose file', exact: true })).toBeEnabled();
  await page
    .getByLabel('Open local MuseScore file')
    .setInputFiles(path.resolve('tests/fixtures/authored/basic.mscx'));
  await page.getByRole('button', { name: 'Edit score', exact: true }).click();
  await expect(page.getByRole('button', { name: 'C4', exact: true })).toBeVisible();
  await page.getByLabel('Open local MuseScore file').setInputFiles({
    name: 'invalid.mscx',
    mimeType: 'application/xml',
    buffer: Buffer.from('<invalid>'),
  });
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('button', { name: 'C4', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'C4', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Apply pitch', exact: true })).toBeEnabled();
  await page
    .getByLabel('Open local MuseScore file')
    .setInputFiles(path.resolve('tests/fixtures/authored/basic.mscx'));
  await expect(page.getByRole('img', { name: 'Sheet music' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit score', exact: true })).toBeEnabled();
  await expect(page.getByRole('complementary', { name: 'Score controls' })).toHaveCount(0);
});

test('worker failure disables native actions and permits original-file rescue', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const NativeWorker = Worker;
    globalThis.Worker = class extends NativeWorker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        (globalThis as typeof globalThis & { faultWorker?: Worker }).faultWorker = this;
      }
    };
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Choose file', exact: true })).toBeEnabled();
  await page
    .getByLabel('Open local MuseScore file')
    .setInputFiles(path.resolve('tests/fixtures/authored/basic.mscx'));
  await page.getByRole('button', { name: 'Edit score', exact: true }).click();
  await page.getByRole('button', { name: 'C4', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Shift pitch 1', exact: true })).toBeEnabled();
  await page.evaluate(() => {
    (globalThis as typeof globalThis & { faultWorker?: Worker }).faultWorker?.dispatchEvent(
      new ErrorEvent('error'),
    );
  });
  await page.getByRole('button', { name: 'Shift pitch 1', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Download MSCZ', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Apply pitch', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Download original', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Reopen original', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Reopen original', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit score', exact: true }).click();
  await page.getByRole('button', { name: 'C4', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Apply pitch', exact: true })).toBeEnabled();
});

test('all ten inspector command families use native undo transactions', async ({ page }) => {
  page.on('dialog', (dialog) => void dialog.accept());
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Choose file', exact: true })).toBeEnabled();
  await page
    .getByLabel('Open local MuseScore file')
    .setInputFiles(path.resolve('tests/fixtures/authored/basic.mscx'));
  await page.getByRole('button', { name: 'Edit score', exact: true }).click();
  const idle = () => expect(page.getByRole('status')).not.toContainText('Working');
  const note = () => page.getByRole('button', { name: 'C4', exact: true }).click();
  const chord = () =>
    page
      .getByRole('button', { name: /^Chord · staff/ })
      .first()
      .click();
  const undo = async () => {
    await idle();
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await idle();
    await expect(page.getByRole('button', { name: 'C4', exact: true })).toBeVisible();
  };
  await note();
  await page.getByRole('combobox', { name: 'Accidental', exact: true }).selectOption('1');
  await page.getByRole('button', { name: 'Apply pitch', exact: true }).click();
  await idle();
  await expect(page.getByRole('button', { name: 'C♯4', exact: true })).toBeVisible();
  await undo();
  await note();
  await page.getByRole('button', { name: 'Shift pitch 12', exact: true }).click();
  await idle();
  await expect(page.getByRole('button', { name: 'C5', exact: true })).toBeVisible();
  await undo();
  await chord();
  await page.getByRole('combobox', { name: 'Step', exact: true }).selectOption('E');
  await page.getByRole('button', { name: 'Add chord tone', exact: true }).click();
  await idle();
  await expect(page.getByRole('button', { name: 'E4', exact: true })).toBeVisible();
  await undo();
  await note();
  await page.getByRole('button', { name: 'Remove note', exact: true }).click();
  await idle();
  await expect(page.getByRole('button', { name: 'C4', exact: true })).toHaveCount(0);
  await undo();
  await page
    .getByRole('button', { name: /^Rest · staff/ })
    .first()
    .click();
  await page.getByRole('combobox', { name: 'Step', exact: true }).selectOption('D');
  await page.getByRole('button', { name: 'Replace rest with note', exact: true }).click();
  await idle();
  await expect(page.getByRole('button', { name: 'D4', exact: true })).toBeVisible();
  await undo();
  await chord();
  await page.getByRole('combobox', { name: 'Value', exact: true }).selectOption('2');
  await page.getByRole('button', { name: 'Apply duration', exact: true }).click();
  await idle();
  await expect(page.getByRole('button', { name: /^Chord · staff.*1\/2$/ })).toBeVisible();
  await undo();
  await chord();
  await page.getByLabel('Text', { exact: true }).fill('C7');
  await page.getByRole('button', { name: 'Apply chord symbol', exact: true }).click();
  await idle();
  await expect(page.getByRole('button', { name: 'Chord symbol: C7', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Chord symbol: C7', exact: true }).click();
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('Dm');
  await page.getByRole('button', { name: 'Apply chord symbol', exact: true }).click();
  await idle();
  await expect(page.getByRole('button', { name: 'Chord symbol: Dm', exact: true })).toBeVisible();
  await undo();
  await expect(page.getByRole('button', { name: 'Chord symbol: C7', exact: true })).toBeVisible();
  await undo();
  await chord();
  await page.getByLabel('Text', { exact: true }).fill('test');
  await page.getByRole('button', { name: 'Apply lyric', exact: true }).click();
  await idle();
  await expect(page.getByRole('button', { name: 'Lyric 1: test', exact: true })).toBeVisible();
  await undo();
  await page.getByRole('button', { name: 'Append measures', exact: true }).click();
  await idle();
  await expect(
    page.getByRole('combobox', { name: 'Measure', exact: true }).locator('option'),
  ).toHaveCount(3);
  await undo();
  await page.getByRole('button', { name: 'Insert before measure', exact: true }).click();
  await idle();
  await expect(
    page.getByRole('combobox', { name: 'Measure', exact: true }).locator('option'),
  ).toHaveCount(3);
  await undo();
  await page.getByRole('button', { name: 'Delete measure', exact: true }).click();
  await idle();
  await expect(
    page.getByRole('combobox', { name: 'Measure', exact: true }).locator('option'),
  ).toHaveCount(1);
  await undo();
  await expect(page.getByRole('alert')).toHaveCount(0);
});
