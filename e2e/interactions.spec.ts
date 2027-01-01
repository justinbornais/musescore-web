import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

async function open(page: Page, twoNotes = false) {
  page.on('dialog', (dialog) => void dialog.accept());
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Choose file', exact: true })).toBeEnabled();
  if (twoNotes) {
    const xml = (await readFile('tests/fixtures/authored/basic.mscx', 'utf8')).replace(
      '<Rest><durationType>quarter</durationType></Rest>',
      '<Chord><durationType>quarter</durationType><Note><pitch>62</pitch><tpc>16</tpc></Note></Chord>',
    );
    await page.getByLabel('Open local MuseScore file').setInputFiles({
      name: 'two-notes.mscx',
      mimeType: 'application/xml',
      buffer: Buffer.from(xml),
    });
  } else
    await page
      .getByLabel('Open local MuseScore file')
      .setInputFiles(path.resolve('tests/fixtures/authored/basic.mscx'));
  await page.getByRole('button', { name: 'Edit score', exact: true }).click();
  await page.getByRole('button', { name: 'C4', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Apply pitch', exact: true })).toBeEnabled();
}
const idle = async (page: Page) => expect(page.getByRole('status')).not.toContainText('Working');

test('Ctrl wheel zooms only the score and preserves the pointer anchor', async ({ page }) => {
  await open(page);
  const box = await page.getByRole('img').boundingBox();
  if (!box) throw new Error('Score missing');
  const toolbar = await page.locator('header').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + 120);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -150);
  await page.keyboard.up('Control');
  await expect(page.getByRole('combobox', { name: 'Zoom', exact: true })).not.toHaveValue('100');
  const enlarged = await page.getByRole('img').boundingBox();
  if (!enlarged) throw new Error('Zoomed page missing');
  expect(Math.abs(enlarged.x + enlarged.width / 2 - (box.x + box.width / 2))).toBeLessThan(4);
  expect(Math.abs(enlarged.y + (enlarged.height * 120) / box.height - (box.y + 120))).toBeLessThan(
    4,
  );
  expect(enlarged?.width).toBeGreaterThan(box.width);
  expect((await page.locator('header').boundingBox())?.width).toBe(toolbar?.width);
  const outside = await page.locator('header').evaluate((node) => {
    const event = new WheelEvent('wheel', {
      ctrlKey: true,
      deltaY: -100,
      bubbles: true,
      cancelable: true,
    });
    node.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(outside).toBe(false);
});
test('chromatic and octave arrows retain selection and ignore text fields', async ({ page }) => {
  await open(page);
  await page.keyboard.press('ArrowUp');
  await idle(page);
  await expect(page.getByRole('button', { name: 'C♯4', exact: true })).toBeVisible();
  await page.keyboard.press('ArrowUp');
  await idle(page);
  await expect(page.getByRole('button', { name: 'D4', exact: true })).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await idle(page);
  await expect(page.getByRole('button', { name: 'D♭4', exact: true })).toBeVisible();
  await page.keyboard.press('Control+ArrowUp');
  await idle(page);
  await expect(page.getByRole('button', { name: 'D♭5', exact: true })).toBeVisible();
  const input = page.getByRole('textbox', { name: 'Text', exact: true });
  await input.fill('Eb');
  await input.press('5');
  await input.press('ArrowDown');
  await expect(input).toHaveValue('Eb5');
  await expect(page.getByRole('button', { name: 'D♭5', exact: true })).toBeVisible();
});
test('one vertical pitch drag is one undo transaction and Escape cancels a drag', async ({
  page,
}) => {
  await open(page);
  const note = await page.locator('.selection-overlay').boundingBox(),
    paper = await page.getByRole('img').boundingBox();
  if (!note || !paper) throw new Error('Native geometry missing');
  // Authored fixture uses the standard 210.058 mm page and 1.75 mm staff space.
  const distance = (paper.width * 1.75) / 210.058;
  await page.mouse.move(note.x + note.width / 2, note.y + note.height / 2);
  await page.mouse.down();
  await page.mouse.move(note.x + note.width / 2, note.y + note.height / 2 - distance, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'E4', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await idle(page);
  await expect(page.getByRole('button', { name: 'C4', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  const restored = await page.locator('.selection-overlay').boundingBox();
  if (!restored) throw new Error('Selection lost');
  await page.mouse.move(restored.x + restored.width / 2, restored.y + restored.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    restored.x + restored.width / 2,
    restored.y + restored.height / 2 - distance,
    { steps: 3 },
  );
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await idle(page);
  await expect(page.getByRole('button', { name: 'C4', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});
test('duration keys 1–8 fill and consume rests, including a tied cross-bar breve', async ({
  page,
}) => {
  await open(page);
  for (const [key, duration] of [
    ['1', '1/64'],
    ['2', '1/32'],
    ['3', '1/16'],
    ['4', '1/8'],
    ['5', '1/4'],
    ['6', '1/2'],
    ['7', '1/1'],
  ]) {
    await page.keyboard.press(key);
    await idle(page);
    await expect(
      page.getByRole('button', { name: new RegExp(`^Chord · staff.*${duration}$`) }),
    ).toBeVisible();
  }
  await page.keyboard.press('8');
  await idle(page);
  await expect(page.getByRole('button', { name: 'C4', exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Measure', exact: true }).selectOption({ label: '2' });
  await expect(page.getByRole('button', { name: 'C4', exact: true })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download MSCZ', exact: true }).click();
  await download;
  await expect(page.getByRole('alert')).toHaveCount(0);
});
test('MuseScore articulation shortcuts toggle natively and S adds an undoable slur', async ({
  page,
}) => {
  await open(page, true);
  for (const [key, name] of [
    ['V', 'accent'],
    ['S', 'staccato'],
    ['N', 'tenuto'],
    ['O', 'marcato'],
  ]) {
    await page.keyboard.press(`Shift+${key}`);
    await idle(page);
    await expect(page.getByLabel('Current articulations')).toContainText(new RegExp(name, 'i'));
    await page.keyboard.press(`Shift+${key}`);
    await idle(page);
    await expect(page.getByLabel('Current articulations')).toHaveText('No articulations');
  }
  await page.keyboard.press('s');
  await idle(page);
  await expect(page.getByText('1 starting slur', { exact: true })).toBeVisible();
  await page.keyboard.press('s');
  await idle(page);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await idle(page);
  await expect(page.getByText('No starting slur', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await idle(page);
  await expect(page.getByText('1 starting slur', { exact: true })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download MSCZ', exact: true }).click();
  await download;
  await expect(page.getByRole('alert')).toHaveCount(0);
});
test('Eb is parsed as E flat and shown in pitch controls and chord root', async ({ page }) => {
  await open(page);
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('Eb');
  await expect(page.getByLabel('Chord root')).toHaveText('Chord root: E · Flat');
  await page.getByRole('button', { name: 'Apply chord symbol', exact: true }).click();
  await idle(page);
  await expect(page.getByRole('combobox', { name: 'Step', exact: true })).toHaveValue('E');
  await expect(page.getByRole('combobox', { name: 'Accidental', exact: true })).toHaveValue('-1');
  await expect(page.getByRole('button', { name: 'Chord symbol: Eb', exact: true })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download MSCZ', exact: true }).click();
  await download;
  await expect(page.getByRole('alert')).toHaveCount(0);
});
