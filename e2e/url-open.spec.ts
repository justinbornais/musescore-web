import { test, expect } from '@playwright/test';
import { createServer, type ServerResponse, type IncomingHttpHeaders } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { zipSync, strToU8 } from 'fflate';

// Authored basic exercise only. This server owns all remote-score responses.
let bytes: Uint8Array;
let origin: string;
let requests: { url: string; headers: IncomingHttpHeaders; method: string | undefined }[] = [];
let pending: ServerResponse | undefined;
const server = createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost');
  requests.push({ url: request.url ?? '', headers: request.headers, method: request.method });
  if (url.pathname !== '/no-cors.mscz') response.setHeader('Access-Control-Allow-Origin', '*');
  response.setHeader('Content-Type', 'application/octet-stream');
  if (url.pathname === '/redirect.mscz') {
    response.writeHead(302, { Location: '/Exercise.mscz' });
    response.end();
    return;
  }
  if (url.pathname === '/slow.mscz') {
    pending = response;
    response.writeHead(200);
    response.flushHeaders();
    return;
  }
  if (url.pathname === '/large.mscz') {
    response.writeHead(200, { 'Content-Length': String(20 * 1024 * 1024 + 1) });
    // Keep the response open until the client rejects its declared size. A truncated
    // body can become a network error before Firefox exposes response headers.
    response.write(new Uint8Array([0]));
    return;
  }
  if (
    url.pathname === '/retry.mscz' &&
    requests.filter((item) => item.url === '/retry.mscz').length === 1
  ) {
    response.writeHead(503);
    response.end();
    return;
  }
  if (url.pathname === '/corrupt.mscz') {
    response.end('This is not a score archive.');
    return;
  }
  response.end(bytes);
});
test.beforeAll(async () => {
  bytes = zipSync({
    'score.mscx': new Uint8Array(await readFile('tests/fixtures/authored/basic.mscx')),
    'META-INF/container.xml': strToU8(
      '<container><rootfiles><rootfile full-path="score.mscx"/></rootfiles></container>',
    ),
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server failed');
  origin = `http://127.0.0.1:${address.port}`;
});
test.beforeEach(() => {
  requests = [];
  pending = undefined;
});
test.afterEach(() => {
  pending?.end(bytes);
});
test.afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});
const linked = (source: string) => `/?${new URLSearchParams({ url: source })}`;

test('CORS MSCZ URL automatically opens and remains natively editable', async ({ page }) => {
  page.on('dialog', (dialog) => void dialog.accept());
  await page.goto(linked(`${origin}/An%20exercise.mscz?download=1&token=authored-only`));
  await expect(page.getByRole('img', { name: 'Sheet music' })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Score controls' })).toHaveCount(0);
  expect(requests).toHaveLength(1);
  expect(requests[0].url).toBe('/An%20exercise.mscz?download=1&token=authored-only');
  expect(requests[0].method).toBe('GET');
  expect(requests[0].headers.cookie).toBeUndefined();
  expect(requests[0].headers.referer).toBeUndefined();
  await page.getByRole('button', { name: 'Edit score', exact: true }).click();
  expect(requests).toHaveLength(1);
  await page.getByRole('button', { name: 'C4', exact: true }).click();
  await page.getByRole('button', { name: 'Shift pitch 1', exact: true }).click();
  await expect(page.getByRole('button', { name: /^(C♯4|D♭4)$/ })).toBeVisible();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download MSCZ', exact: true }).click();
  // WebKit GTK normalizes spaces in a browser-suggested download filename.
  expect((await downloading).suggestedFilename()).toMatch(/^An[ _]exercise-edited\.mscz$/);
  await expect(page.getByRole('alert')).toHaveCount(0);
});
test('URL downloads omit existing cookies and referrers', async ({
  page,
  context,
  browserName,
}) => {
  // Independently reproduced with bare native fetch, both API-seeded and HTTP-set
  // cookies: the Windows WebKit/Curl test port sends cookies despite omit. Keep
  // the assertion visible as an expected platform failure; Linux CI must pass it.
  await context.addCookies([{ name: 'privateCookie', value: 'do-not-send', url: origin }]);
  await page.goto(linked(`${origin}/Exercise.mscz`));
  await expect(page.getByRole('img', { name: 'Sheet music' })).toBeVisible();
  expect(requests).toHaveLength(1);
  test.fail(
    browserName === 'webkit' && process.platform === 'win32',
    'Windows WebKit 27.2 ignores fetch credentials: omit for these loopback cookies.',
  );
  expect(requests[0].headers.cookie).toBeUndefined();
  expect(requests[0].headers.referer).toBeUndefined();
});
test('follows a CORS redirect and supports explicit retry after an HTTP failure', async ({
  page,
}) => {
  await page.goto(linked(`${origin}/redirect.mscz`));
  await expect(page.getByRole('img', { name: 'Sheet music' })).toBeVisible();
  expect(requests.map((item) => item.url)).toEqual(['/redirect.mscz', '/Exercise.mscz']);
  await page.goto(linked(`${origin}/retry.mscz`));
  await expect(page.getByRole('region', { name: 'Linked score' })).toContainText('HTTP 503');
  await page.getByRole('button', { name: 'Retry linked score', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Sheet music' })).toBeVisible();
  expect(requests.filter((item) => item.url === '/retry.mscz')).toHaveLength(2);
});
test('cancellation prevents a late download from replacing a manually opened score', async ({
  page,
}) => {
  await page.goto(linked(`${origin}/slow.mscz`));
  await expect.poll(() => requests.some((item) => item.url === '/slow.mscz')).toBe(true);
  await page.getByRole('button', { name: 'Cancel linked score', exact: true }).click();
  await page
    .getByLabel('Open local MuseScore file')
    .setInputFiles(path.resolve('tests/fixtures/authored/basic.mscx'));
  await expect(page.getByRole('img', { name: 'Sheet music' })).toBeVisible();
  pending?.end(bytes);
  await expect(page.locator('header')).toContainText('basic.mscx');
  await expect(page.getByRole('alert')).toHaveCount(0);
});
test('file URLs explain filesystem access and offer the local picker', async ({ page }) => {
  const fileRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().startsWith('file:')) fileRequests.push(request.url());
  });
  await page.goto(linked('file:///C:/Scores/Linked%20exercise.mscz'));
  await expect(page.getByRole('region', { name: 'Linked score' })).toContainText(
    'Browsers cannot automatically read file:// paths.',
  );
  await expect(
    page.getByRole('button', { name: 'Choose linked local file', exact: true }),
  ).toBeEnabled();
  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose linked local file', exact: true }).click();
  await (await choosing).setFiles(path.resolve('tests/fixtures/authored/basic.mscx'));
  await expect(page.getByRole('img', { name: 'Sheet music' })).toBeVisible();
  expect(fileRequests).toEqual([]);
  expect(requests).toEqual([]);
});
test('CORS, size and native admission failures keep local opening available', async ({ page }) => {
  for (const [endpoint, message] of [
    ['no-cors.mscz', 'CORS'],
    ['large.mscz', '20 MiB'],
    ['corrupt.mscz', 'was not opened'],
  ]) {
    await page.goto(linked(`${origin}/${endpoint}`));
    await expect(page.getByRole('region', { name: 'Linked score' })).toContainText(message);
    await expect(page.getByRole('button', { name: 'Choose file', exact: true })).toBeEnabled();
    await expect(page.locator('.event-list')).toHaveCount(0);
  }
  await page
    .getByLabel('Open local MuseScore file')
    .setInputFiles(path.resolve('tests/fixtures/authored/basic.mscx'));
  await expect(page.getByRole('img', { name: 'Sheet music' })).toBeVisible();
});
