import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, copyFile, readdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { format } from 'prettier';

const root = fileURLToPath(new URL('../', import.meta.url));
const build = path.join(root, 'engine/.build/native-configure');
const local = process.argv.includes('--local');
const release = process.argv.includes('--release');
const names = ['webmscore.lib.js', 'webmscore.lib.wasm', 'webmscore.lib.data'];
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
let manifest;
if (local || release) {
  const cache = await readFile(path.join(build, 'CMakeCache.txt'), 'utf8');
  const development = /MUSE_WEB_FAST_LINK[^=]*=ON/.test(cache);
  if (release && development) throw new Error('Rebuild without FastLink before publishing.');
  if (release)
    execFileSync('git', ['diff', '--quiet', 'HEAD', '--', 'engine/bridge', 'engine/build'], {
      cwd: root,
      windowsHide: true,
    });
  const assets = [];
  const qtWorker = JSON.parse(
    await readFile(
      path.join(
        process.env.MUSESCORE_TOOLS_ROOT ?? 'C:/DevTools/musescore-web',
        'Qt/6.10.2/wasm_worker/musescore-web-worker.json',
      ),
      'utf8',
    ),
  );
  for (const relativePath of names) {
    const bytes = await readFile(path.join(build, relativePath));
    assets.push({ relativePath, bytes: bytes.length, sha256: sha(bytes) });
  }
  const buildId = `native-${sha(JSON.stringify(assets)).slice(0, 24)}`;
  manifest = {
    manifestVersion: 1,
    buildId,
    nativeBaseVersion: '4.7.5',
    supportedSchemas: ['4.50', '4.70'],
    development,
    assets,
    source: {
      repository: 'https://github.com/partitioncloud/webmscore',
      commit: '4ced072818bb74f4b3d4e5a8bc28df88d1d67172',
      project: 'https://github.com/justinbornais/musescore-web',
      projectRevision: execFileSync('git', ['rev-parse', 'HEAD'], {
        cwd: root,
        encoding: 'utf8',
        windowsHide: true,
      }).trim(),
      bridgeSha256: sha(await readFile(path.join(root, 'engine/bridge/project_bridge.inc'))),
      qt: '6.10.2',
      emscripten: '4.0.7',
      qtWorker: {
        originalSourceSha256: qtWorker.source,
        patchedSourceSha256: qtWorker.patchedSource,
        coreArchiveSha256: qtWorker.archive,
      },
    },
  };
  if (release) {
    const tag = `engine-${buildId}`;
    for (const asset of assets)
      asset.downloadUrl = `https://github.com/justinbornais/musescore-web/releases/download/${tag}/${asset.relativePath}`;
    await writeFile(
      path.join(root, 'engine/artifact.manifest.json'),
      await format(JSON.stringify(manifest), { parser: 'json' }),
    );
  }
} else
  manifest = JSON.parse(await readFile(path.join(root, 'engine/artifact.manifest.json'), 'utf8'));
if (!/^[a-z0-9-]+$/.test(manifest.buildId) || manifest.assets.length !== 3)
  throw new Error('Invalid artifact lock');
const target = path.join(root, 'public/engine', manifest.buildId);
await mkdir(target, { recursive: true });
for (const asset of manifest.assets) {
  if (!names.includes(asset.relativePath) || !/^[a-f0-9]{64}$/.test(asset.sha256))
    throw new Error('Invalid artifact input');
  let bytes;
  for (const candidate of [
    path.join(target, asset.relativePath),
    path.join(build, asset.relativePath),
  ]) {
    try {
      const cached = await readFile(candidate);
      if (cached.length === asset.bytes && sha(cached) === asset.sha256) {
        bytes = cached;
        break;
      }
    } catch {
      /* Try immutable download when no matching local file is available. */
    }
  }
  if (!bytes) {
    if (
      !asset.downloadUrl?.startsWith(
        `https://github.com/justinbornais/musescore-web/releases/download/engine-${manifest.buildId}/`,
      )
    )
      throw new Error('Invalid artifact URL');
    const response = await fetch(asset.downloadUrl);
    if (!response.ok) throw new Error('Qualified engine download failed');
    bytes = Buffer.from(await response.arrayBuffer());
  }
  if (bytes.length !== asset.bytes || sha(bytes) !== asset.sha256)
    throw new Error('Engine asset integrity check failed');
  await writeFile(path.join(target, asset.relativePath), bytes);
}
await writeFile(
  path.join(root, 'public/engine/manifest.json'),
  JSON.stringify(manifest, null, 2) + '\n',
);
// The staging tree contains only generated runtime versions. Keep one qualified build.
const staging = path.resolve(root, 'public/engine');
for (const entry of await readdir(staging, { withFileTypes: true })) {
  if (
    entry.isDirectory() &&
    /^native-[a-f0-9]{24}$/.test(entry.name) &&
    entry.name !== manifest.buildId
  ) {
    const old = path.resolve(staging, entry.name);
    if (path.dirname(old) !== staging) throw new Error('Invalid staging cleanup target');
    await rm(old, { recursive: true, force: true, maxRetries: 5 });
  }
}
// License texts accompany runtime assets; source revisions and build recipes are public.
await copyFile(path.join(root, 'LICENSE'), path.join(target, 'LICENSE.txt'));
await copyFile(
  path.join(root, 'public/THIRD_PARTY_NOTICES.txt'),
  path.join(target, 'THIRD_PARTY_NOTICES.txt'),
);
await writeFile(
  path.join(target, 'SOURCE.txt'),
  `MuseScore Web: https://github.com/justinbornais/musescore-web\nNative source: https://github.com/partitioncloud/webmscore/tree/4ced072818bb74f4b3d4e5a8bc28df88d1d67172\nQt source: https://download.qt.io/official_releases/qt/6.10/6.10.2/submodules/\nBuild and Qt patch: engine/build in the project source.\n`,
);
console.log(
  `Verified and staged ${manifest.buildId}${manifest.development ? ' (development link)' : ''}`,
);
