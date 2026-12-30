import { INPUT_LIMITS, validBasename } from '../domain/contracts';

class ScoreUrlError extends Error {}

export type ScoreUrl =
  | { kind: 'remote' | 'local'; url: string; filename: string }
  | { kind: 'invalid'; message: string };

export function parseScoreUrl(search: string): ScoreUrl | null {
  const values = new URLSearchParams(search).getAll('url');
  if (!values.length) return null;
  try {
    if (values.length !== 1 || !values[0] || values[0].length > 8192) throw new Error();
    const url = new URL(values[0]);
    if (!['http:', 'https:', 'file:'].includes(url.protocol) || url.username || url.password)
      throw new Error();
    const filename = decodeURIComponent(url.pathname.split('/').at(-1) ?? '').normalize('NFC');
    if (!validBasename(filename) || !/\.(mscz|mscx)$/i.test(filename)) throw new Error();
    url.hash = '';
    return { kind: url.protocol === 'file:' ? 'local' : 'remote', url: url.href, filename };
  } catch {
    return {
      kind: 'invalid',
      message:
        'Use one url parameter containing an absolute HTTP(S) or file URL ending in .mscz or .mscx, without embedded credentials.',
    };
  }
}

/** Download bytes only. Native admission remains the existing worker's responsibility. */
export async function downloadScoreUrl(
  source: Extract<ScoreUrl, { url: string }>,
  signal: AbortSignal,
  options: { fetch?: typeof fetch; timeoutMs?: number } = {},
): Promise<File> {
  if (source.kind !== 'remote') throw new Error('Choose the local file from your device.');
  if (signal.aborted) throw new DOMException('Canceled', 'AbortError');
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, options.timeoutMs ?? 30_000);
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    const response = await (options.fetch ?? fetch)(source.url, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!response.ok)
      throw new ScoreUrlError(`The linked score server returned HTTP ${response.status}.`);
    if (Number(response.headers.get('Content-Length')) > INPUT_LIMITS.maxFileBytes)
      throw new ScoreUrlError('The linked score exceeds the 20 MiB file limit.');
    if (!response.body) throw new ScoreUrlError('The linked score response was empty.');
    reader = response.body.getReader();
    const chunks: ArrayBuffer[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (controller.signal.aborted) throw new DOMException('Canceled', 'AbortError');
      if (done) break;
      size += value.byteLength;
      if (size > INPUT_LIMITS.maxFileBytes)
        throw new ScoreUrlError('The linked score exceeds the 20 MiB file limit.');
      const copy = new Uint8Array(value.byteLength);
      copy.set(value);
      chunks.push(copy.buffer);
    }
    if (!size) throw new ScoreUrlError('The linked score response was empty.');
    return new File(chunks, source.filename, { type: 'application/octet-stream' });
  } catch (cause) {
    if (reader) void reader.cancel().catch(() => {});
    controller.abort();
    if (signal.aborted) throw new DOMException('Canceled', 'AbortError');
    if (timedOut)
      throw new Error('Downloading the linked score timed out. Retry or choose a file.', { cause });
    // Fetch failures may contain signed URLs; report useful context without echoing them.
    if (cause instanceof ScoreUrlError) throw cause;
    throw new Error(
      'The linked score could not be downloaded. Check the URL, network and server CORS permissions. HTTPS pages may block HTTP sources.',
      { cause },
    );
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
    reader?.releaseLock();
  }
}
