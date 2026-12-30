import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const inputs = [
  ['Native', path.join(root, 'engine/.upstream')],
  ['Qt', process.env.MUSESCORE_QT_SOURCE ?? 'C:/DevTools/musescore-web/Qt/6.10.2/Src/qtbase'],
];
const sections = [
  'MuseScore Web — third party notices\n\nThe application is GPL-3.0-only. Native MuseScore source is pinned in engine/upstream.lock.json; exact runtime build inputs are in engine/artifact.manifest.json. Corresponding source, submodule revisions, local bridge and Qt patches, and build instructions: https://github.com/justinbornais/musescore-web . Qt 6.10.2 source: https://download.qt.io/official_releases/qt/6.10/6.10.2/submodules/ . Embedded fonts retain their original names and licenses. No fonts have been modified. These notices include upstream component notices conservatively, including optional components.',
];
async function walk(label, base, relative = '') {
  for (const entry of (await readdir(path.join(base, relative), { withFileTypes: true })).sort(
    (a, b) => a.name.localeCompare(b.name),
  )) {
    const next = path.join(relative, entry.name);
    if (entry.isDirectory()) {
      if (!['.git', 'tests', 'test', 'examples', 'doc'].includes(entry.name))
        await walk(label, base, next);
    } else if (
      entry.isFile() &&
      entry.name.endsWith('.sfd') &&
      label === 'Native' &&
      relative.startsWith('fonts')
    ) {
      const lines = (await readFile(path.join(base, next), 'utf8'))
        .split(/\r?\n/)
        .filter((line) => /^(Copyright:|LangName:)/.test(line));
      sections.push(`Font metadata/${next}\n${lines.join('\n')}`);
    } else if (
      entry.isFile() &&
      (/^(LICENSE|LICENCE|COPYING|COPYRIGHT|NOTICE|OFL)(\.|$)/i.test(entry.name) ||
        relative === 'LICENSES' ||
        next.replaceAll('\\', '/') === 'fonts/gootville/readme.txt')
    ) {
      const bytes = await readFile(path.join(base, next));
      if (bytes.length > 512000 || bytes.includes(0)) continue;
      sections.push(
        `${label}/${next.replaceAll('\\', '/')}\n${'='.repeat(60)}\n${bytes.toString('utf8')}`,
      );
    }
  }
}
for (const [label, base] of inputs) await walk(label, base);
for (const name of ['react', 'react-dom', 'dompurify', 'saxes', 'xmlchars', 'fflate', 'scheduler'])
  await walk(`JavaScript/${name}`, path.join(root, 'node_modules', name));
await writeFile(path.join(root, 'public/THIRD_PARTY_NOTICES.txt'), sections.join('\n\n'));
console.log(`Collected ${sections.length - 1} upstream license notices.`);
