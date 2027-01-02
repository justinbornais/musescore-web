import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';

const [baselineDir, candidateDir = 'dist'] = process.argv.slice(2);
if (!baselineDir) throw new Error('Pass the baseline and candidate production build directories.');

const fonts = [
  'Bravura',
  'Leland',
  'Emmentaler',
  'Gonville',
  'MuseJazz',
  'Petaluma',
  'Finale Maestro',
  'Finale Broadway',
];
const exercise = (await readFile('tests/fixtures/authored/basic.mscx', 'utf8'))
  .replace(
    '<Chord><durationType>quarter',
    '<Harmony><root>14</root><base>18</base></Harmony><Chord><durationType>quarter',
  )
  .replace('</Note></Chord>', '</Note><Lyrics><text>Oh</text></Lyrics></Chord>')
  .replace(
    '<Rest><durationType>quarter',
    '<Harmony><root>15</root></Harmony><Rest><durationType>quarter',
  );
const cases = fonts.map((font) => ({ name: font, font, score: exercise }));
cases.push({
  name: 'Leland with fretboard summary',
  font: 'Leland',
  score: exercise.replace(/(<Staff id="1">)(?=\s*<Measure>)/, '$1<FBox/>'),
});

async function renderFonts(outDir, browser) {
  const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0 } });
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}`);
    const image = page.getByRole('img', { name: 'Sheet music' });
    const transpose = page.getByRole('combobox', { name: 'Transpose' });
    const picture = async () => {
      const png = await image.evaluate(async (element) => {
        await element.decode();
        const canvas = document.createElement('canvas');
        canvas.width = element.naturalWidth;
        canvas.height = element.naturalHeight;
        const drawing = canvas.getContext('2d');
        if (!drawing) throw new Error('Canvas unavailable');
        drawing.drawImage(element, 0, 0);
        return canvas.toDataURL();
      });
      return createHash('sha256').update(png).digest('hex');
    };
    const results = [];
    for (const { name, font, score } of cases) {
      const previous = (await image.count()) ? await image.getAttribute('src') : null;
      await page.getByLabel('Open local MuseScore file').setInputFiles({
        name: 'font-exercise.mscx',
        mimeType: 'application/xml',
        buffer: Buffer.from(
          score.replace(
            '<Score>',
            `<Score><Style><musicalSymbolFont>${font}</musicalSymbolFont></Style>`,
          ),
        ),
      });
      await expect(transpose).toHaveValue('');
      if (previous) await expect(image).not.toHaveAttribute('src', previous);
      const original = await picture();
      const transposed = [];
      for (const choice of ['-3', '6', '']) {
        const priorSource = await image.getAttribute('src');
        await transpose.selectOption(choice);
        await expect(transpose).toBeEnabled();
        await expect(transpose).toHaveValue(choice);
        await expect(image).not.toHaveAttribute('src', priorSource);
        transposed.push(await picture());
      }
      assert.notEqual(transposed[0], original, `${name} should render a different score in E-flat`);
      assert.equal(transposed[2], original, `${name} should restore the original engraving`);
      results.push([original, ...transposed]);
    }
    assert.equal(new Set(results.map(([original]) => original)).size, cases.length);
    return results;
  } finally {
    await context.close();
    await new Promise((resolve) => server.httpServer.close(resolve));
  }
}

const browser = await chromium.launch();
try {
  const baseline = await renderFonts(baselineDir, browser);
  const candidate = await renderFonts(candidateDir, browser);
  for (const [index, { name }] of cases.entries()) {
    assert.deepEqual(candidate[index], baseline[index], `${name} engraving changed`);
    console.log(`${name}: identical pixels in original, E-flat, F-sharp and restored original`);
  }
} finally {
  await browser.close();
}
