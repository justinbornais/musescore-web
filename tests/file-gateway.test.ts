import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { FileGateway } from '../src/files/FileGateway';

const exercise =
  '<?xml version="1.0" encoding="UTF-8"?><museScore version="4.50"><Score><Staff id="1"><Measure><voice><Rest><durationType>whole</durationType></Rest></voice></Measure></Staff></Score></museScore>';
const buffer = (value: Uint8Array) => new Uint8Array(value).buffer;
function packageBytes(entries: Record<string, Uint8Array> = {}, main = 'score.mscx') {
  return buffer(
    zipSync(
      {
        'META-INF/container.xml': strToU8(
          `<container><rootfiles><rootfile full-path="${main}"/></rootfiles></container>`,
        ),
        [main]: strToU8(exercise),
        ...entries,
      },
      { level: 0 },
    ),
  );
}

describe('native file admission and packaging', () => {
  it('bounds master staff and measure counts before entering native code', () => {
    const score = (content: string) =>
      buffer(strToU8(`<museScore version="4.70"><Score>${content}</Score></museScore>`));
    expect(() => FileGateway.admit('large.mscx', score('<Staff/>'.repeat(33)))).toThrow(
      /too many master staves/,
    );
    expect(() =>
      FileGateway.admit('large.mscx', score(`<Staff>${'<Measure/>'.repeat(2001)}</Staff>`)),
    ).toThrow(/too many master measures/);
  });
  it('admits bounded UTF-8 XML and retains an immutable original', () => {
    const bytes = strToU8(exercise),
      original = buffer(bytes);
    const gateway = FileGateway.admit('Exercise.MSCX', original);
    new Uint8Array(original).fill(0);
    expect(new TextDecoder().decode(gateway.originalBytes())).toBe(exercise);
    const copy = new Uint8Array(gateway.originalBytes());
    copy.fill(0);
    expect(gateway.readNative((bytes) => new TextDecoder().decode(bytes))).toBe(exercise);
    expect(gateway.schema).toBe('4.50');
  });

  it('selects the master root even when styles and an excerpt precede it', () => {
    const bytes = buffer(
      zipSync({
        'score_style.mss': strToU8('<museScore version="4.50"><Style/></museScore>'),
        'Excerpts/part/part.mscx': strToU8(exercise),
        'master.mscx': strToU8(exercise),
        'META-INF/container.xml': strToU8(
          '<container><rootfiles><rootfile full-path="score_style.mss"/><rootfile full-path="Excerpts/part/part.mscx"/><rootfile full-path="master.mscx"/></rootfiles></container>',
        ),
      }),
    );
    const gateway = FileGateway.admit('example.mscz', bytes);
    expect(gateway.rootName).toBe('master.mscx');
    expect(gateway.serializationSafe).toBe(true);
  });

  it.each(['../score.mscx', 'a\\score.mscx', 'score.txt', ''])(
    'rejects invalid input name %s',
    (name) => {
      expect(() => FileGateway.admit(name, buffer(strToU8(exercise)))).toThrow();
    },
  );

  it('rejects empty, truncated, invalid UTF-8, future schema and non-UTF8 declarations', () => {
    for (const value of [
      new Uint8Array(),
      new Uint8Array([0xff]),
      strToU8('<museScore>'),
      strToU8(exercise.replace('4.50', '5.00')),
      strToU8(exercise.replace('UTF-8', 'UTF-16')),
    ]) {
      expect(() => FileGateway.admit('score.mscx', buffer(value))).toThrow();
    }
    expect(() => FileGateway.admit('score.mscz', new ArrayBuffer(1))).toThrow();
  });

  it('rejects entity/DOCTYPE expansion, processing instructions and excessive XML depth', () => {
    for (const text of [
      '<!DOCTYPE museScore [<!ENTITY x "value">]><museScore version="4.50">&x;</museScore>',
      '<?unsafe content?><museScore version="4.50"/>',
      '<museScore version="4.50">' + '<node>'.repeat(128) + '</node>'.repeat(128) + '</museScore>',
    ])
      expect(() => FileGateway.admit('score.mscx', buffer(strToU8(text)))).toThrow();
  });

  it('rejects ambiguous roots, missing manifests and missing declared resources', () => {
    expect(() =>
      FileGateway.admit('score.mscz', packageBytes({ 'other.mscx': strToU8(exercise) })),
    ).toThrow();
    expect(() =>
      FileGateway.admit('score.mscz', buffer(zipSync({ 'score.mscx': strToU8(exercise) }))),
    ).toThrow();
    expect(() =>
      FileGateway.admit(
        'score.mscz',
        packageBytes({
          'META-INF/container.xml': strToU8(
            '<container><rootfile full-path="missing.mscx"/></container>',
          ),
        }),
      ),
    ).toThrow();
  });

  it('rejects path traversal, case collisions and active/nested resources', () => {
    const cases: Record<string, Uint8Array>[] = [
      { '../outside.txt': new Uint8Array([1]) },
      { 'Score.mscx': strToU8(exercise) },
      { 'plugin.qml': strToU8('content') },
      { 'inner.zip': new Uint8Array([1]) },
      { 'Pictures/image.svg': strToU8('<svg/>') },
    ];
    for (const entries of cases)
      expect(() => FileGateway.admit('score.mscz', packageBytes(entries))).toThrow();
  });

  it('rejects corruption via CRC and invalid central-directory bounds', () => {
    const bytes = new Uint8Array(packageBytes());
    const header = new DataView(bytes.buffer);
    const start = 30 + header.getUint16(26, true) + header.getUint16(28, true);
    bytes[start] = (bytes[start] ?? 0) ^ 1;
    expect(() => FileGateway.admit('score.mscz', bytes.buffer)).toThrow();
    const second = new Uint8Array(packageBytes());
    new DataView(second.buffer).setUint32(second.length - 6, 0xffffffff, true);
    expect(() => FileGateway.admit('score.mscz', second.buffer)).toThrow();
  });

  it('blocks serialization for unclassified content while retaining original bytes', () => {
    const bytes = packageBytes({ 'unknown-custom.bin': new Uint8Array([7]) });
    const gateway = FileGateway.admit('score.mscz', bytes);
    expect(gateway.serializationSafe).toBe(false);
    expect(new Uint8Array(gateway.originalBytes())).toEqual(new Uint8Array(bytes));
    expect(() => gateway.packageExport(packageBytes(), 'mscz')).toThrow();
  });

  it('preserves classified opaque resources and blocks unsafe MSCX conversion', () => {
    const png = new Uint8Array(
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
        'base64',
      ),
    );
    const gateway = FileGateway.admit('score.mscz', packageBytes({ 'Pictures/pixel.png': png }));
    const exported = gateway.packageExport(packageBytes(), 'mscz');
    expect(Array.from(unzipSync(new Uint8Array(exported))['Pictures/pixel.png'] ?? [])).toEqual(
      Array.from(png),
    );
    expect(() => gateway.packageExport(buffer(strToU8(exercise)), 'mscx')).toThrow();
    const oversized = png.slice();
    new DataView(oversized.buffer).setUint32(16, 20000);
    new DataView(oversized.buffer).setUint32(20, 20000);
    expect(() =>
      FileGateway.admit('score.mscz', packageBytes({ 'Pictures/pixel.png': oversized })),
    ).toThrow();
  });

  it.runIf(Boolean(process.env.MUSESCORE_SMOKE_SCORE))(
    'admits the supplied local integration score without exposing content',
    () => {
      const file = process.env.MUSESCORE_SMOKE_SCORE;
      if (!file) return;
      const gateway = FileGateway.admit('integration.mscz', buffer(readFileSync(file)));
      expect(gateway.schema).toBe('4.70');
      expect(gateway.serializationSafe).toBe(true);
    },
  );
});
