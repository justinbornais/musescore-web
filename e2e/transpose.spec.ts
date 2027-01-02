import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function openExercise(page: Page, name: string, xml: string) {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Choose file', exact: true })).toBeEnabled();
  await page.getByLabel('Open local MuseScore file').setInputFiles({
    name,
    mimeType: 'application/xml',
    buffer: Buffer.from(xml),
  });
  await expect(page.getByRole('img', { name: 'Sheet music' })).toBeVisible();
  return page.getByRole('combobox', { name: 'Transpose', exact: true });
}

function engraving(page: Page) {
  return page
    .getByRole('img', { name: 'Sheet music' })
    .evaluate(async (image: HTMLImageElement) => {
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 560;
      canvas.height = Math.round((canvas.width * image.naturalHeight) / image.naturalWidth);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas unavailable');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL();
    });
}

test('viewer transposes to E-flat with flat note and chord spellings and preserves the native edit', async ({
  page,
}) => {
  page.on('dialog', (dialog) => void dialog.accept());
  const basic = await readFile('tests/fixtures/authored/basic.mscx', 'utf8');
  // C, F and G are transposed to E-flat, A-flat and B-flat. The second measure
  // modulates to G. The slash chord gives native transposition a separate bass.
  const exercise = basic
    .replace(
      '<Chord><durationType>quarter</durationType><Note><pitch>60',
      '<Harmony><root>14</root><base>18</base></Harmony><Chord><durationType>quarter</durationType><Note><pitch>60',
    )
    .replace(
      '<Rest><durationType>quarter</durationType></Rest>',
      '<Chord><durationType>quarter</durationType><Note><pitch>65</pitch><tpc>13</tpc></Note></Chord>',
    )
    .replace(
      '<Rest><durationType>quarter</durationType></Rest>',
      '<Chord><durationType>quarter</durationType><Note><pitch>67</pitch><tpc>15</tpc></Note></Chord>',
    )
    .replace(/(<\/Measure>\s*<Measure><voice>)/, '$1<KeySig><accidental>1</accidental></KeySig>');
  const transpose = await openExercise(page, 'flat-keys.mscx', exercise);
  const image = page.getByRole('img', { name: 'Sheet music' });
  expect(await transpose.locator('option').count()).toBe(16);
  const original = await image.getAttribute('src');
  const originalEngraving = await engraving(page);
  await transpose.selectOption({ label: 'E♭ major / C minor' });
  await expect(transpose).toHaveValue('-3');
  await expect(image).not.toHaveAttribute('src', original ?? '');
  await expect.poll(() => engraving(page)).not.toBe(originalEngraving);
  await expect(page.getByRole('complementary', { name: 'Score controls' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit score', exact: true }).click();
  for (const name of ['E♭4', 'A♭4', 'B♭4']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
  }
  await expect(page.getByRole('button', { name: /^Chord symbol: E[b♭]\/G$/ })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Edits not downloaded');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download MSCX', exact: true }).click();
  const chunks = [];
  for await (const chunk of await (await download).createReadStream()) chunks.push(chunk);
  const xml = Buffer.concat(chunks).toString('utf8');
  const signatures = [...xml.matchAll(/<KeySig>([\s\S]*?)<\/KeySig>/g)];
  expect(
    signatures.map((match) => Number(/<concertKey>(-?\d+)<\/concertKey>/.exec(match[1])?.[1])),
  ).toEqual([-3, -2]);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'C4', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Chord symbol: C/E', exact: true })).toBeVisible();
});

test('changing preview keys uses the original pitches and Original key restores its engraving', async ({
  page,
}) => {
  const basic = await readFile('tests/fixtures/authored/basic.mscx', 'utf8');
  const transpose = await openExercise(page, 'changes.mscx', basic);
  const source = await engraving(page);
  for (const fifths of ['5', '-3', '']) {
    await transpose.selectOption(fifths);
    await expect(transpose).toBeEnabled();
    await expect(transpose).toHaveValue(fifths);
  }
  await expect.poll(() => engraving(page)).toBe(source);
  await transpose.selectOption('5');
  await expect(transpose).toHaveValue('5');
  await transpose.selectOption('-3');
  await expect(transpose).toHaveValue('-3');
  await page.getByRole('button', { name: 'Edit score', exact: true }).click();
  await expect(page.getByRole('button', { name: 'E♭4', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'D♯4', exact: true })).toHaveCount(0);
});

test('a rejected transposition keeps the original viewer usable', async ({ page }) => {
  const basic = await readFile('tests/fixtures/authored/basic.mscx', 'utf8');
  const transpose = await openExercise(
    page,
    'microtonal.mscx',
    basic.replace('<pitch>60</pitch>', '<pitch>60</pitch><tuning>50</tuning>'),
  );
  const image = page.getByRole('img', { name: 'Sheet music' });
  const original = await image.getAttribute('src');
  await transpose.selectOption('-3');
  await expect(page.getByRole('alert')).toContainText('cannot be safely transposed');
  await expect(transpose).toHaveValue('');
  await expect(image).toHaveAttribute('src', original ?? '');
  await expect(page.getByRole('button', { name: 'Edit score', exact: true })).toBeEnabled();
});
