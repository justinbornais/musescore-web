import { Inflate, zipSync } from 'fflate';
import { SaxesParser } from 'saxes';
import { INPUT_LIMITS, type ErrorCode, type FileFormat } from '../domain/contracts';

export class FileAdmissionError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}
const fail = (code: ErrorCode, message: string): never => {
  throw new FileAdmissionError(code, message);
};
const decoder = new TextDecoder('utf-8', { fatal: true });
const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
function crc(bytes: Uint8Array): number {
  let value = 0xffffffff;
  for (const byte of bytes) value = (value >>> 8) ^ (crcTable[(value ^ byte) & 255] ?? 0);
  return (value ^ 0xffffffff) >>> 0;
}

function pathName(value: string): string {
  if (
    [...value].length > 512 ||
    !value ||
    value.includes('\\') ||
    value.includes(':') ||
    value.startsWith('/') ||
    value.includes('\0') ||
    value.split('/').some((part) => part === '..' || part === '.')
  )
    fail('INVALID_FILE', 'The score contains an unsafe archive path.');
  return value.normalize('NFC');
}

/** Enumerates before extracting; bounds actual output in small compressed chunks. */
function archive(input: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
  const range = (start: number, length: number) => {
    if (start < 0 || length < 0 || start > input.length - length)
      fail('INVALID_FILE', 'The archive is truncated.');
  };
  const u16 = (at: number) => {
    range(at, 2);
    return view.getUint16(at, true);
  };
  const u32 = (at: number) => {
    range(at, 4);
    return view.getUint32(at, true);
  };
  let end = input.length - 22;
  while (end >= Math.max(0, input.length - 65557) && u32(end) !== 0x06054b50) end--;
  if (end < 0 || u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== input.length)
    fail('INVALID_FILE', 'Invalid ZIP directory.');
  const count = u16(end + 10),
    directorySize = u32(end + 12),
    directoryStart = u32(end + 16);
  if (u16(end + 4) !== 0 || u16(end + 6) !== 0 || u16(end + 8) !== count || count === 65535)
    fail('INVALID_FILE', 'Split and ZIP64 archives are unsupported.');
  if (count > INPUT_LIMITS.maxEntries) fail('ARCHIVE_LIMIT', 'The archive has too many entries.');
  range(directoryStart, directorySize);
  if (directoryStart + directorySize !== end) fail('INVALID_FILE', 'Invalid ZIP directory bounds.');
  const entries: {
    name: string;
    size: number;
    compressed: number;
    method: number;
    checksum: number;
    offset: number;
    flags: number;
    rawName: Uint8Array;
  }[] = [];
  const names = new Set<string>();
  let at = directoryStart;
  let total = 0;
  for (let index = 0; index < count; index++) {
    range(at, 46);
    if (u32(at) !== 0x02014b50) fail('INVALID_FILE', 'Invalid ZIP entry.');
    const flags = u16(at + 8),
      method = u16(at + 10),
      checksum = u32(at + 16),
      compressed = u32(at + 20),
      size = u32(at + 24);
    const nameLength = u16(at + 28),
      extra = u16(at + 30),
      comment = u16(at + 32),
      offset = u32(at + 42);
    range(at + 46, nameLength + extra + comment);
    const rawName = input.slice(at + 46, at + 46 + nameLength);
    let name: string;
    try {
      name = pathName(decoder.decode(rawName));
    } catch (error) {
      if (error instanceof FileAdmissionError) throw error;
      return fail('INVALID_FILE', 'Archive filenames must be UTF-8.');
    }
    const normalized = name.toLowerCase();
    if (names.has(normalized)) fail('INVALID_FILE', 'The archive has colliding paths.');
    names.add(normalized);
    if (flags & 1 || ![0, 8].includes(method) || u16(at + 34) !== 0)
      fail('INVALID_FILE', 'Encrypted or unsupported ZIP entries cannot be opened.');
    if (
      size > INPUT_LIMITS.maxEntryBytes ||
      (size > 1024 * 1024 && size > Math.max(1, compressed) * 200)
    )
      fail('ARCHIVE_LIMIT', 'An archive entry exceeds its expansion limit.');
    total += size;
    if (total > INPUT_LIMITS.maxExpandedBytes)
      fail('ARCHIVE_LIMIT', 'The expanded archive is too large.');
    entries.push({ name, size, compressed, method, checksum, offset, flags, rawName });
    at += 46 + nameLength + extra + comment;
  }
  if (at !== end) fail('INVALID_FILE', 'ZIP entry count does not match the directory.');
  const output = new Map<string, Uint8Array>();
  const spans: [number, number][] = [];
  for (const entry of entries) {
    const { offset, compressed, size, method, name } = entry;
    range(offset, 30);
    if (u32(offset) !== 0x04034b50 || u16(offset + 6) !== entry.flags || u16(offset + 8) !== method)
      fail('INVALID_FILE', 'ZIP local header does not match its directory.');
    const nameLength = u16(offset + 26),
      extra = u16(offset + 28),
      start = offset + 30 + nameLength + extra;
    range(offset + 30, nameLength + extra);
    range(start, compressed);
    if (start + compressed > directoryStart)
      fail('INVALID_FILE', 'ZIP entry overlaps its directory.');
    const localName = input.subarray(offset + 30, offset + 30 + nameLength);
    if (
      localName.length !== entry.rawName.length ||
      localName.some((byte, index) => byte !== entry.rawName[index])
    )
      fail('INVALID_FILE', 'ZIP filename mismatch.');
    if (
      !(entry.flags & 8) &&
      (u32(offset + 14) !== entry.checksum ||
        u32(offset + 18) !== compressed ||
        u32(offset + 22) !== size)
    )
      fail('INVALID_FILE', 'ZIP local entry size mismatch.');
    const finish = start + compressed;
    let spanEnd = finish;
    if (entry.flags & 8) {
      const descriptor = u32(finish) === 0x08074b50 ? finish + 4 : finish;
      if (
        u32(descriptor) !== entry.checksum ||
        u32(descriptor + 4) !== compressed ||
        u32(descriptor + 8) !== size
      )
        fail('INVALID_FILE', 'ZIP data descriptor does not match its directory.');
      spanEnd = descriptor + 12;
      if (spanEnd > directoryStart) fail('INVALID_FILE', 'ZIP descriptor overlaps its directory.');
    }
    if (spans.some(([begin, end]) => offset < end && spanEnd > begin))
      fail('INVALID_FILE', 'ZIP entries overlap.');
    spans.push([offset, spanEnd]);
    const data = new Uint8Array(size);
    let written = 0;
    const receive = (chunk: Uint8Array) => {
      if (chunk.length > size - written)
        fail('ARCHIVE_LIMIT', 'Actual ZIP expansion exceeds the declared limit.');
      data.set(chunk, written);
      written += chunk.length;
    };
    try {
      if (method === 0) receive(input.subarray(start, finish));
      else {
        const inflate = new Inflate(receive);
        if (!compressed) inflate.push(new Uint8Array(), true);
        for (let position = start; position < finish; position += 1024)
          inflate.push(
            input.subarray(position, Math.min(position + 1024, finish)),
            position + 1024 >= finish,
          );
      }
    } catch (error) {
      if (error instanceof FileAdmissionError) throw error;
      fail('INVALID_FILE', 'The compressed entry is invalid.');
    }
    if (written !== size || crc(data) !== entry.checksum)
      fail('INVALID_FILE', 'Archive integrity validation failed.');
    if (!name.endsWith('/')) output.set(name, data);
  }
  return output;
}

interface XmlInfo {
  root: string;
  schema: string;
  roots: string[];
  imagePaths: string[];
  masterMeasures: number[];
}
function xml(bytes: Uint8Array): XmlInfo {
  if (bytes.length > INPUT_LIMITS.maxRootXmlBytes)
    fail('DOCUMENT_LIMIT', 'Score XML exceeds its byte limit.');
  let text: string;
  try {
    text = decoder.decode(bytes);
  } catch {
    return fail('INVALID_XML', 'Score XML must be valid UTF-8.');
  }
  const info: XmlInfo = { root: '', schema: '', roots: [], imagePaths: [], masterMeasures: [] };
  let depth = 0,
    nodes = 0;
  const stack: string[] = [];
  const parser = new SaxesParser({ xmlns: false });
  parser.on('error', () => fail('INVALID_XML', 'The score contains malformed XML.'));
  parser.on('doctype', () =>
    fail('INVALID_XML', 'XML document types and entities are not allowed.'),
  );
  parser.on('xmldecl', (decl) => {
    if (decl.encoding && !/^utf-?8$/i.test(decl.encoding))
      fail('INVALID_XML', 'Only UTF-8 score XML is supported.');
  });
  parser.on('processinginstruction', () =>
    fail('INVALID_XML', 'XML processing instructions are not allowed.'),
  );
  parser.on('opentag', (tag) => {
    if (++depth > INPUT_LIMITS.maxXmlDepth || ++nodes > INPUT_LIMITS.maxXmlNodes)
      fail('DOCUMENT_LIMIT', 'XML structure exceeds its limits.');
    stack.push(tag.name);
    if (
      stack.length === 3 &&
      stack[0] === 'museScore' &&
      stack[1] === 'Score' &&
      tag.name === 'Staff'
    ) {
      info.masterMeasures.push(0);
      if (info.masterMeasures.length > INPUT_LIMITS.maxStaves)
        fail('DOCUMENT_LIMIT', 'The score has too many master staves.');
    }
    if (
      stack.length === 4 &&
      stack[1] === 'Score' &&
      stack[2] === 'Staff' &&
      tag.name === 'Measure'
    ) {
      const index = info.masterMeasures.length - 1;
      info.masterMeasures[index] = (info.masterMeasures[index] ?? 0) + 1;
      if ((info.masterMeasures[index] ?? 0) > INPUT_LIMITS.maxMeasures)
        fail('DOCUMENT_LIMIT', 'The score has too many master measures.');
    }
    if (depth === 1) {
      info.root = tag.name;
      info.schema = String(tag.attributes.version ?? '');
    }
    if (tag.name === 'rootfile')
      info.roots.push(pathName(String(tag.attributes['full-path'] ?? '')));
    for (const [name, value] of Object.entries(tag.attributes)) {
      if (
        (name === 'href' || name === 'xlink:href' || name === 'src') &&
        typeof value === 'string' &&
        value &&
        !value.startsWith('#')
      )
        fail('INVALID_FILE', 'External resource references are not allowed.');
    }
  });
  parser.on('text', (value) => {
    if (stack.at(-1) === 'path' && stack.includes('Image'))
      info.imagePaths.push(pathName(value.trim()));
  });
  parser.on('closetag', () => {
    depth--;
    stack.pop();
  });
  try {
    for (let start = 0; start < text.length; start += 16_384)
      parser.write(text.slice(start, start + 16_384));
    parser.close();
  } catch (error) {
    if (error instanceof FileAdmissionError) throw error;
    fail('INVALID_XML', 'The score contains malformed XML.');
  }
  return info;
}

type Role = 'writer' | 'opaque' | 'generated' | 'unknown';
function imagePixels(bytes: Uint8Array, name: string): number {
  let width = 0,
    height = 0;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (/\.png$/i.test(name)) {
    if (
      bytes.length < 24 ||
      [137, 80, 78, 71, 13, 10, 26, 10].some((value, index) => bytes[index] !== value) ||
      String.fromCharCode(...bytes.subarray(12, 16)) !== 'IHDR'
    )
      fail('INVALID_FILE', 'Invalid embedded PNG image.');
    width = view.getUint32(16);
    height = view.getUint32(20);
  } else {
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8)
      fail('INVALID_FILE', 'Invalid embedded JPEG image.');
    let at = 2;
    while (at + 4 <= bytes.length) {
      if (bytes[at++] !== 0xff) break;
      while (bytes[at] === 0xff) at++;
      const marker = bytes[at++];
      if (marker === 0xda || marker === 0xd9) break;
      if (marker === 0x01 || (marker !== undefined && marker >= 0xd0 && marker <= 0xd7)) continue;
      if (at + 2 > bytes.length) break;
      const length = view.getUint16(at);
      if (length < 2 || length > bytes.length - at) break;
      if (
        marker !== undefined &&
        [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(
          marker,
        ) &&
        length >= 8
      ) {
        height = view.getUint16(at + 3);
        width = view.getUint16(at + 5);
        break;
      }
      at += length;
    }
  }
  if (!width || !height) return fail('INVALID_FILE', 'An embedded image has invalid dimensions.');
  if (width * height > 16_000_000)
    return fail('DOCUMENT_LIMIT', 'An embedded image exceeds 16 megapixels.');
  return width * height;
}
function role(name: string): Role {
  if (
    /^(META-INF\/container\.xml|[^/]+\.mscx|score_style\.mss|automation\.json|audiosettings\.json|viewsettings\.json)$/i.test(
      name,
    ) ||
    /^Excerpts\/[^/]+\/([^/]+\.(mscx|mss)|viewsettings\.json|audiosettings\.json)$/i.test(name)
  )
    return 'writer';
  if (/^(Pictures|Images)\/[^/]+\.(png|jpe?g)$/i.test(name)) return 'opaque';
  if (/^Thumbnails\//i.test(name)) return 'generated';
  return 'unknown';
}

export class FileGateway {
  private constructor(
    readonly name: string,
    readonly format: FileFormat,
    readonly schema: string,
    readonly rootName: string,
    private readonly original: Uint8Array,
    readonly serializationSafe: boolean,
    private readonly resources: Map<string, Uint8Array>,
  ) {}

  static admit(name: string, input: ArrayBuffer, ownership: 'copy' | 'take' = 'copy'): FileGateway {
    // eslint-disable-next-line no-control-regex -- filenames must not contain path separators or controls.
    if (!name || [...name].length > 240 || /[\\/\x00-\x1f]/u.test(name))
      fail('INVALID_FILE', 'Choose a local score filename.');
    if (!input.byteLength || input.byteLength > INPUT_LIMITS.maxFileBytes)
      fail('DOCUMENT_LIMIT', 'Choose a score no larger than 20 MiB.');
    const original = new Uint8Array(ownership === 'take' ? input : input.slice(0));
    const format = name.toLowerCase().endsWith('.mscz')
      ? 'mscz'
      : name.toLowerCase().endsWith('.mscx')
        ? 'mscx'
        : fail('INVALID_FILE', 'Choose an MSCZ or MSCX score.');
    let rootName = 'score.mscx';
    const entries = format === 'mscz' ? archive(original) : new Map([[rootName, original]]);
    if (format === 'mscz') {
      const container = entries.get('META-INF/container.xml');
      if (!container) return fail('INVALID_FILE', 'The score container manifest is missing.');
      const manifest = xml(container);
      if (manifest.root !== 'container') fail('INVALID_FILE', 'Invalid score container manifest.');
      for (const root of manifest.roots)
        if (!entries.has(root)) fail('MISSING_RESOURCE', 'A declared score resource is missing.');
      const roots = [...entries.keys()].filter(
        (path) => !path.includes('/') && path.toLowerCase().endsWith('.mscx'),
      );
      if (roots.length !== 1)
        fail('AMBIGUOUS_ROOT', 'The archive must contain exactly one master score.');
      rootName = roots[0] ?? '';
    }
    const root = entries.get(rootName);
    if (!root) return fail('INVALID_FILE', 'The master score is missing.');
    const metadata = xml(root);
    if (metadata.root !== 'museScore' || !['4.50', '4.70'].includes(metadata.schema))
      fail(
        'UNSUPPORTED_VERSION',
        'This score schema is not supported by the current engine build.',
      );
    let decodedPixels = 0;
    let serializationSafe = true;
    const resources = new Map<string, Uint8Array>();
    for (const [path, bytes] of entries) {
      const entryRole = role(path);
      if (entryRole === 'unknown') serializationSafe = false;
      else if (entryRole === 'opaque') resources.set(path, bytes);
      if (/\.(png|jpe?g)$/i.test(path)) {
        decodedPixels += imagePixels(bytes, path);
        if (decodedPixels * 4 > 64 * 1024 * 1024)
          fail('DOCUMENT_LIMIT', 'The score exceeds the decoded image budget.');
      }
      if (/\.(mscx|mss|xml)$/i.test(path) && path !== rootName && path !== 'META-INF/container.xml')
        xml(bytes);
      if (/\.(zip|mscz|svg|html|js|qml)$/i.test(path))
        fail('INVALID_FILE', 'The score contains an unsupported active or nested resource.');
    }
    for (const resource of metadata.imagePaths)
      if (!entries.has(resource)) fail('MISSING_RESOURCE', 'An embedded score image is missing.');
    return new FileGateway(
      name,
      format,
      metadata.schema,
      rootName,
      original,
      serializationSafe,
      resources,
    );
  }

  originalBytes(): ArrayBuffer {
    return this.original.slice().buffer;
  }
  /** Synchronous consumer must read the view without mutating or retaining it. */
  readNative<T>(consume: (bytes: Uint8Array) => T): T {
    return consume(this.original);
  }

  packageExport(native: ArrayBuffer, format: FileFormat): ArrayBuffer {
    if (!this.serializationSafe)
      return fail('UNSAFE_EDIT', 'Unknown package content prevents safe edited export.');
    if (format === 'mscx') {
      if (this.resources.size)
        return fail('EXPORT_FAILED', 'Use MSCZ to preserve embedded resources.');
      FileGateway.admit('validated.mscx', native, 'take');
      return native.slice(0);
    }
    const emitted = archive(new Uint8Array(native));
    for (const [name, bytes] of this.resources) {
      const existing = emitted.get(name);
      if (
        existing &&
        (existing.length !== bytes.length || existing.some((byte, index) => byte !== bytes[index]))
      )
        fail('EXPORT_FAILED', 'An embedded resource changed unexpectedly.');
      emitted.set(name, bytes);
    }
    const result = zipSync(Object.fromEntries(emitted), { level: 6 });
    FileGateway.admit('validated.mscz', result.buffer, 'take');
    return result.buffer;
  }
}
