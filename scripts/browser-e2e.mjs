import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdtemp, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import { withBrowser } from '../engine/tests/BrowserSession.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = path.resolve(root, 'dist');
const fixture = path.resolve(
  process.env.MUSESCORE_SMOKE_SCORE ?? path.join(root, 'tests/fixtures/authored/basic.mscx'),
);
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost');
    const file = path.resolve(
      dist,
      '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname),
    );
    if (!file.startsWith(dist + path.sep)) {
      response.writeHead(403);
      response.end();
      return;
    }
    const mime = file.endsWith('.js')
      ? 'text/javascript'
      : file.endsWith('.wasm')
        ? 'application/wasm'
        : file.endsWith('.css')
          ? 'text/css'
          : file.endsWith('.html')
            ? 'text/html'
            : file.endsWith('.json')
              ? 'application/json'
              : 'application/octet-stream';
    response.setHeader('Content-Type', mime);
    response.end(await readFile(file));
  } catch {
    response.writeHead(404);
    response.end();
  }
});
const downloads = await mkdtemp(path.join(os.tmpdir(), 'musescore-web-download-'));
try {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = process.env.MUSESCORE_TEST_URL ?? `http://127.0.0.1:${server.address().port}/`;
  await withBrowser(url, async ({ call, cdp, evaluate, wait, version, events }) => {
    events.add((event) => {
      if (event.method === 'Page.javascriptDialogOpening')
        void call('Page.handleJavaScriptDialog', { accept: true });
    });
    console.log('Browser stage: engine readiness');
    await cdp('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
    await wait(
      `Array.from(document.querySelectorAll('button')).some(button=>button.textContent==='Choose file'&&!button.disabled)`,
    );
    const input = await evaluate(`document.querySelector('input[type=file]')`, false);
    console.log('Browser stage: open local score');
    await call('DOM.setFileInputFiles', { files: [fixture], objectId: input.objectId });
    await wait(
      `document.querySelector('img')?.naturalWidth>0&&document.querySelectorAll('.event-list li').length>0`,
    );
    assert.equal(await evaluate(`document.querySelector('[role=alert]')?.textContent??''`), '');
    console.log('Browser stage: native page rendered');
    const click = async (text) =>
      evaluate(
        `(()=>{const button=Array.from(document.querySelectorAll('button')).find(button=>button.textContent===${JSON.stringify(text)}&&!button.disabled);if(!button)throw new Error('Button unavailable');button.click();})()`,
      );
    if (!process.env.MUSESCORE_SMOKE_SCORE) {
      await click('C4');
      await wait(
        `Array.from(document.querySelectorAll('button')).some(button=>button.textContent==='Apply pitch'&&!button.disabled)`,
      );
      await evaluate(`document.querySelector('button[aria-label="Shift pitch 1"]').click()`);
      await wait(
        `Array.from(document.querySelectorAll('button')).some(button=>button.textContent==='Undo'&&!button.disabled)&&!Array.from(document.querySelectorAll('[role=status]')).some(node=>node.textContent.includes('Working'))`,
      );
      await wait(
        `Array.from(document.querySelectorAll('.event-list button')).some(button=>button.textContent.includes('♯')||button.textContent.includes('♭'))`,
      );
      await click('Undo');
      await wait(
        `Array.from(document.querySelectorAll('.event-list button')).some(button=>button.textContent==='C4')&&!Array.from(document.querySelectorAll('[role=status]')).some(node=>node.textContent.includes('Working'))`,
      );
      await click('Redo');
      await wait(
        `Array.from(document.querySelectorAll('.event-list button')).some(button=>button.textContent.includes('♯')||button.textContent.includes('♭'))&&!Array.from(document.querySelectorAll('[role=status]')).some(node=>node.textContent.includes('Working'))`,
      );
      await click('Download MSCZ');
      await wait(
        `!Array.from(document.querySelectorAll('[role=status]')).some(node=>node.textContent.includes('Working'))`,
        60000,
      );
      assert.equal(await evaluate(`document.querySelector('[role=alert]')?.textContent??''`), '');
      const deadline = Date.now() + 20000;
      let files = [];
      while (Date.now() < deadline) {
        files = (await readdir(downloads)).filter((name) => name.endsWith('.mscz'));
        if (files.length) break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      assert.equal(files.length, 1, 'Native download was not offered');
      const entries = unzipSync(new Uint8Array(await readFile(path.join(downloads, files[0]))));
      const main = Object.keys(entries).find(
        (name) => !name.includes('/') && name.endsWith('.mscx'),
      );
      assert.ok(main);
      assert.match(new TextDecoder().decode(entries[main]), /<pitch>61<\/pitch>/);
    }
    console.log(
      JSON.stringify({
        browser: version.product,
        ready: true,
        nativePageRendered: true,
        workflow: process.env.MUSESCORE_SMOKE_SCORE
          ? 'private-score-open-preview'
          : 'open-pitch-undo-redo-download-reopen-validation',
        passed: true,
      }),
    );
  });
} finally {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await rm(downloads, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
