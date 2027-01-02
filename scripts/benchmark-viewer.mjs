import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';

const [outDir = 'dist', runCount = '5'] = process.argv.slice(2);
const basic = await readFile('tests/fixtures/authored/basic.mscx', 'utf8');
// Repeat an authored measure with four quarter notes for a multi-page workload.
const measure =
  '<Measure><voice>' +
  '<Chord><durationType>quarter</durationType><Note><pitch>60</pitch><tpc>14</tpc></Note></Chord>'.repeat(
    4,
  ) +
  '</voice></Measure>';
const xml = basic.replace(/(<\/voice><\/Measure>\s*<\/Staff>)/, (end) =>
  end.replace('</Staff>', measure.repeat(98) + '</Staff>'),
);
const payload = { name: 'benchmark.mscx', mimeType: 'application/xml', buffer: Buffer.from(xml) };
const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0 } });
const { port } = server.httpServer.address();
let assetGets = 0;
server.httpServer.on('request', (request) => {
  if (/\/webmscore\.lib\.(wasm|data)$/.test(request.url ?? '')) assetGets++;
});
let browser;
const samples = [];
try {
  browser = await chromium.launch();
  for (let run = 0; run < Number(runCount); run++) {
    const context = await browser.newContext({ acceptDownloads: true });
    try {
      const page = await context.newPage();
      page.on('dialog', (dialog) => void dialog.accept());
      const sample = {};
      const priorAssetGets = assetGets;
      const timed = async (name, action) => {
        const start = performance.now();
        await action();
        sample[name] = Math.round(performance.now() - start);
      };
      const button = (name) => page.getByRole('button', { name, exact: true });
      const image = page.getByRole('img');
      const score = () => image.evaluate((element) => element.decode());
      const updatedScore = async (action) => {
        const previous = await image.getAttribute('src');
        if (!previous) throw new Error('Missing rendered page');
        await action();
        await expect(image).not.toHaveAttribute('src', previous);
        await score();
      };
      await timed('startup', async () => {
        await page.goto(`http://127.0.0.1:${port}`);
        await expect(button('Choose file')).toBeEnabled();
      });
      await timed('open', async () => {
        await page.getByLabel('Open local MuseScore file').setInputFiles(payload);
        await score();
      });
      const transpose = page.getByRole('combobox', { name: 'Transpose' });
      await timed('transpose', () =>
        updatedScore(async () => {
          await transpose.selectOption('-3');
          await expect(transpose).toHaveValue('-3');
        }),
      );
      await updatedScore(() => button('Next page').click());
      await timed('revisitPage', () => updatedScore(() => button('Previous page').click()));
      await button('Edit score').click();
      await button('E♭4').first().click();
      const overlay = page.locator('.selection-overlay');
      const target = await overlay.boundingBox();
      if (!target) throw new Error('Missing selection bounds');
      await timed('hitTest', async () => {
        await page.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
        await expect(button('Shift pitch 1')).toBeEnabled();
      });
      await expect(button('Shift pitch 1')).toBeEnabled();
      // Measure inside the browser to avoid including Playwright's click and polling intervals.
      sample.edit = await button('Shift pitch 1').evaluate(
        (control) =>
          new Promise((resolve, reject) => {
            const image = document.querySelector('img');
            if (!image) throw new Error('Missing rendered page');
            const previous = image.src;
            const start = window.performance.now();
            const observer = new MutationObserver(() => {
              if (image.src === previous) return;
              clearTimeout(timeout);
              observer.disconnect();
              image
                .decode()
                .then(() => resolve(Math.round(window.performance.now() - start)), reject);
            });
            const timeout = setTimeout(() => {
              observer.disconnect();
              reject(new Error('Edit did not render a new page'));
            }, 15000);
            observer.observe(image, { attributes: true, attributeFilter: ['src'] });
            control.click();
          }),
      );
      await timed('export', async () => {
        const download = page.waitForEvent('download');
        await button('Download MSCZ').click();
        await (await download).path();
      });
      sample.wasmAndDataRequests = assetGets - priorAssetGets;
      samples.push(sample);
    } finally {
      await context.close();
    }
  }
  const medians = Object.fromEntries(
    Object.keys(samples[0]).map((key) => {
      const ordered = samples.map((sample) => sample[key]).sort((a, b) => a - b);
      return [key, ordered[Math.floor(ordered.length / 2)]];
    }),
  );
  console.log(
    JSON.stringify({ chromium: browser.version(), measures: 100, samples, medians }, null, 2),
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
