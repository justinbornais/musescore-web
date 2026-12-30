import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export async function withBrowser(
  url,
  run,
  executable = process.env.BROWSER_PATH ??
    (process.platform === 'win32'
      ? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
      : '/usr/bin/google-chrome'),
) {
  const profile = await mkdtemp(path.join(os.tmpdir(), 'musescore-web-browser-'));
  const browser = spawn(
    executable,
    [
      '--headless=new',
      '--no-first-run',
      '--no-default-browser-check',
      '--remote-debugging-pipe',
      `--user-data-dir=${profile}`,
    ],
    { windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] },
  );
  const pending = new Map(),
    events = new Set();
  let id = 0,
    buffer = '',
    exited = false;
  const cdp = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      if (exited) {
        reject(new Error('Browser exited'));
        return;
      }
      const number = ++id;
      const timer = setTimeout(() => {
        pending.delete(number);
        reject(new Error(`Browser timeout: ${method} ${params.expression?.slice(0, 160) ?? ''}`));
      }, 30000);
      pending.set(number, { resolve, reject, timer });
      browser.stdio[3].write(
        JSON.stringify({ id: number, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0',
      );
    });
  const stop = () => {
    exited = true;
    for (const request of pending.values()) {
      clearTimeout(request.timer);
      request.reject(new Error('Browser exited'));
    }
    pending.clear();
  };
  browser.on('exit', stop);
  browser.on('error', stop);
  browser.stdio[4].on('data', (bytes) => {
    buffer += bytes.toString('utf8');
    let end;
    while ((end = buffer.indexOf('\0')) !== -1) {
      const message = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      if (message.method) {
        for (const event of events) event(message);
        continue;
      }
      const request = pending.get(message.id);
      if (!request) continue;
      pending.delete(message.id);
      clearTimeout(request.timer);
      if (message.error) request.reject(new Error(`CDP error: ${message.error.message}`));
      else request.resolve(message.result);
    }
  });
  try {
    const version = await cdp('Browser.getVersion');
    const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
    const call = (method, params = {}) => cdp(method, params, sessionId);
    await call('Page.enable');
    await call('Runtime.enable');
    const evaluate = async (expression, byValue = true) => {
      const response = await call('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: byValue,
        userGesture: true,
      });
      if (response.exceptionDetails)
        throw new Error(
          `Browser evaluation failed: ${response.exceptionDetails.exception?.description ?? response.exceptionDetails.text}`,
        );
      return byValue ? response.result.value : response.result;
    };
    const wait = async (expression, timeout = 45000) => {
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) {
        if (await evaluate(expression)) return;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      const diagnostic = await evaluate(
        `document.querySelector('[role=alert]')?.textContent??document.querySelector('[role=status]')?.textContent??document.title`,
      );
      throw new Error(`Browser condition timed out: ${expression}; ${diagnostic}`);
    };
    await call('Page.navigate', { url });
    await wait(`location.href===${JSON.stringify(url)}&&document.readyState==='complete'`);
    await run({ call, cdp, evaluate, wait, events, sessionId, version, profile });
  } finally {
    try {
      await cdp('Browser.close');
    } catch {
      browser.kill();
    }
    if (browser.exitCode === null)
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          browser.kill();
          resolve();
        }, 3000);
        browser.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}
