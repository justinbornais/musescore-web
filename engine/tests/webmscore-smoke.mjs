import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import createWebMscore from '../.build/native-configure/webmscore.lib.js';

const scorePath = process.argv[2];
if (!scorePath) {
  throw new Error('Pass a local .mscz or .mscx path as the first argument.');
}

const absoluteScorePath = path.resolve(scorePath);
const sourceBytes = fs.readFileSync(absoluteScorePath);
const sourceDigest = await import('node:crypto').then(({ createHash }) =>
  createHash('sha256').update(sourceBytes).digest('hex'),
);
const buildDirectory = fileURLToPath(new URL('../.build/native-configure/', import.meta.url));

// This compatibility shim is only for the Node smoke host. Production uses a dedicated browser worker.
globalThis.window = globalThis;
globalThis.location = { pathname: '/' };
globalThis.window.location = globalThis.location;

const module = await createWebMscore({ locateFile: (file) => path.join(buildDirectory, file) });
module.ccall('init', null, ['number', 'number'], [0, 0]);

function readResult(pointer, label) {
  assert.ok(pointer > 0, `${label} returned a null result pointer`);
  const code = module.getValue(pointer, 'i32');
  const size = module.getValue(pointer + 4, 'i32');
  assert.equal(code, 0, `${label} returned engine code ${code}`);
  assert.ok(size >= 0, `${label} returned a negative payload size`);
  const payload = module.HEAPU8.slice(pointer + 8, pointer + 8 + size);
  module._free(pointer);
  return payload;
}

function readScorePointer(pointer, label) {
  const payload = readResult(pointer, label);
  assert.equal(payload.byteLength, 4, `${label} did not return a wasm32 score pointer`);
  return new DataView(payload.buffer, payload.byteOffset, payload.byteLength).getUint32(0, true);
}

const scoreBytes = new Uint8Array(
  sourceBytes.buffer,
  sourceBytes.byteOffset,
  sourceBytes.byteLength,
);
const score = readScorePointer(
  module.ccall(
    'load',
    'number',
    ['string', 'array', 'number', 'number'],
    [path.extname(absoluteScorePath).slice(1).toLowerCase(), scoreBytes, scoreBytes.byteLength, 1],
  ),
  'load',
);

const pagePayload = readResult(
  module.ccall('npages', 'number', ['number', 'number'], [score, -1]),
  'npages',
);
assert.equal(pagePayload.byteLength, 4, 'npages returned an invalid integer payload');
const pageCount = new DataView(
  pagePayload.buffer,
  pagePayload.byteOffset,
  pagePayload.byteLength,
).getUint32(0, true);
assert.ok(pageCount > 0, 'score has no laid out pages');

const svg = readResult(
  module.ccall('saveSvg', 'number', ['number', 'number', 'number', 'number'], [score, 0, 1, -1]),
  'saveSvg',
);
const svgText = new TextDecoder().decode(svg);
assert.match(svgText, /<svg(?:\s|>)/, 'render output is not SVG');
assert.match(svgText, /<path(?:\s|>)/, 'rendered SVG has no notation paths');

const exportedMscz = readResult(
  module.ccall('saveMsc', 'number', ['number', 'number', 'number'], [score, 1, -1]),
  'saveMsc',
);
assert.ok(exportedMscz.byteLength > 4, 'native export is empty');
assert.equal(exportedMscz[0], 0x50, 'native export is not a ZIP package');
assert.equal(exportedMscz[1], 0x4b, 'native export is not a ZIP package');

const reopenedScore = readScorePointer(
  module.ccall(
    'load',
    'number',
    ['string', 'array', 'number', 'number'],
    ['mscz', exportedMscz, exportedMscz.byteLength, 1],
  ),
  'reopen exported mscz',
);
const reopenedPages = readResult(
  module.ccall('npages', 'number', ['number', 'number'], [reopenedScore, -1]),
  'reopened npages',
);
assert.ok(
  new DataView(reopenedPages.buffer, reopenedPages.byteOffset, reopenedPages.byteLength).getUint32(
    0,
    true,
  ) > 0,
  'exported score could not be reopened with a page',
);

assert.equal(
  await import('node:crypto').then(({ createHash }) =>
    createHash('sha256').update(fs.readFileSync(absoluteScorePath)).digest('hex'),
  ),
  sourceDigest,
  'engine changed the input file on disk',
);

module.ccall('destroy', null, ['number'], [reopenedScore]);
module.ccall('destroy', null, ['number'], [score]);
console.log(
  JSON.stringify({
    scoreLoaded: true,
    pageCount,
    svgBytes: svg.byteLength,
    exportedBytes: exportedMscz.byteLength,
  }),
);
