import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const executable = process.argv[2]?.startsWith('--')
  ? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
  : (process.argv[2] ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe');
const engineMode = process.argv.includes('--engine');
const commandMode = process.argv.includes('--commands');
const build = fileURLToPath(
  new URL(
    engineMode ? '../.build/native-configure/' : '../.build/qt-worker-probe/',
    import.meta.url,
  ),
);
const profile = await mkdtemp(path.join(os.tmpdir(), 'musescore-web-worker-probe-'));
const browser = spawn(
  executable,
  [
    '--headless=new',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-debugging-pipe',
    `--user-data-dir=${profile}`,
  ],
  {
    windowsHide: true,
    stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'],
  },
);
const input = browser.stdio[3];
const output = browser.stdio[4];
const pending = new Map();
let ordinal = 0;
let buffer = '';
let pageLoaded;
function cdp(method, params = {}, sessionId) {
  return new Promise((resolve, reject) => {
    const id = ++ordinal;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Browser command timed out: ${method}`));
    }, 30_000);
    pending.set(id, { resolve, reject, timer });
    input.write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0');
  });
}
output.on('data', (bytes) => {
  buffer += bytes.toString('utf8');
  let boundary;
  while ((boundary = buffer.indexOf('\0')) !== -1) {
    const message = JSON.parse(buffer.slice(0, boundary));
    buffer = buffer.slice(boundary + 1);
    if (message.method === 'Page.loadEventFired') pageLoaded?.();
    const request = pending.get(message.id);
    if (!request) continue;
    pending.delete(message.id);
    clearTimeout(request.timer);
    if (message.error) request.reject(new Error(`Browser protocol error: ${message.error.code}`));
    else request.resolve(message.result);
  }
});
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname === '/') {
      response.setHeader('Content-Type', 'text/html');
      response.end('<!doctype html><title>Qt worker probe</title>');
      return;
    }
    if (url.pathname === '/worker.mjs') {
      response.setHeader('Content-Type', 'text/javascript');
      if (engineMode) {
        response.end(await readFile(new URL('../harness/native.worker.mjs', import.meta.url)));
        return;
      }
      response.end(`import create from './qt-worker-probe.mjs';
        try {
          const noDom = typeof window === 'undefined' && typeof document === 'undefined';
          const module = await create();
          module._probeStart();
          await new Promise(resolve => setTimeout(resolve, 80));
          const before = module._probeCounts();
          module._probeDispose();
          await new Promise(resolve => setTimeout(resolve, 80));
          postMessage({ noDom, before, after: module._probeCounts() });
        } catch { postMessage({ failed: true }); }`);
      return;
    }
    if (url.pathname === '/fixture' && engineMode && process.env.MUSESCORE_SMOKE_SCORE) {
      response.setHeader('Content-Type', 'application/octet-stream');
      response.end(await readFile(process.env.MUSESCORE_SMOKE_SCORE));
      return;
    }
    const filename = path.basename(url.pathname);
    if (
      !(engineMode ? /^webmscore\.lib\.(js|wasm|data)$/ : /^qt-worker-probe\.(mjs|wasm)$/).test(
        filename,
      )
    ) {
      response.writeHead(404);
      response.end();
      return;
    }
    response.setHeader(
      'Content-Type',
      filename.endsWith('.wasm')
        ? 'application/wasm'
        : filename.endsWith('.data')
          ? 'application/octet-stream'
          : 'text/javascript',
    );
    response.end(await readFile(path.join(build, filename)));
  } catch {
    response.writeHead(500);
    response.end();
  }
});
try {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const version = await cdp('Browser.getVersion');
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  await cdp('Page.enable', {}, sessionId);
  const loaded = new Promise((resolve) => {
    pageLoaded = resolve;
  });
  await cdp('Page.navigate', { url: `http://127.0.0.1:${port}/` }, sessionId);
  let loadTimer;
  try {
    await Promise.race([
      loaded,
      new Promise((_, reject) => {
        loadTimer = setTimeout(() => reject(new Error('Browser page navigation timed out')), 15000);
      }),
    ]);
  } finally {
    clearTimeout(loadTimer);
  }
  const result = await cdp(
    'Runtime.evaluate',
    {
      awaitPromise: true,
      returnByValue: true,
      expression: `(async () => { const results = []; for (let i=0; i<3; i++) {
      results.push(await new Promise((resolve, reject) => {
        const worker = new Worker('/worker.mjs', { type: 'module' });
        ${engineMode ? `fetch('/fixture').then(response => { if (!response.ok) throw new Error('missing fixture'); return response.arrayBuffer(); }).then(bytes => worker.postMessage({bytes,format:${JSON.stringify(path.extname(process.env.MUSESCORE_SMOKE_SCORE ?? '').slice(1))},commands:${commandMode},history:${process.argv.includes('--history')}}, [bytes])).catch(reject);` : ''}
        const timer = setTimeout(() => { worker.terminate(); reject(new Error('probe timeout')); }, 10000);
        worker.onmessage = event => { clearTimeout(timer); worker.terminate(); resolve(event.data); };
        worker.onerror = () => { clearTimeout(timer); worker.terminate(); reject(new Error('worker failed')); };
      })); } return results; })()`,
    },
    sessionId,
  );
  assert.equal(result.exceptionDetails, undefined, 'Worker probe threw an exception');
  assert.equal(result.result.value.length, 3);
  for (const report of result.result.value) {
    if (engineMode) {
      assert.equal(report.failed, undefined, report.stage);
      assert.equal(report.noDom, true);
      assert.equal(report.measures, commandMode ? 2 : 17);
      assert.equal(report.staves, commandMode ? 1 : 2);
      assert.ok(report.events > 0);
      assert.ok(report.notes > 0);
      assert.equal(report.pages, 1);
      if (commandMode) assert.equal(report.tested.length, 22);
      if (process.argv.includes('--history')) assert.equal(report.historyBounded, true);
    } else assert.deepEqual(report, { noDom: true, before: 100, after: 100 });
  }
  console.log(
    JSON.stringify({
      browser: version.product,
      cycles: 3,
      mode: commandMode
        ? 'native-commands-undo-redo'
        : engineMode
          ? 'native-read-layout'
          : 'qt-timer-fire-cancel-dispose',
      noDomShim: true,
      ...(engineMode ? { linkedParts: result.result.value[0].linkedParts } : {}),
    }),
  );
} finally {
  for (const request of pending.values()) {
    clearTimeout(request.timer);
    request.reject(new Error('Browser closed'));
  }
  pending.clear();
  try {
    await cdp('Browser.close');
  } catch {
    browser.kill();
  }
  if (browser.exitCode === null)
    await new Promise((resolve) => {
      const timeout = setTimeout(() => {
        browser.kill();
        resolve();
      }, 3000);
      browser.once('exit', () => {
        clearTimeout(timeout);
        resolve();
      });
    });
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
