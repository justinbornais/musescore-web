import { createHash } from 'node:crypto';
import { readFile, stat, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { exportArguments, runProcess } from './native-process.mjs';

/** Developer diagnostic only; not a runtime engine or preservation certification. */
export async function diagnoseScore(executable, source) {
  const input = resolve(source);
  const executablePath = resolve(executable);
  const before = createHash('sha256').update(await readFile(input)).digest('hex');
  const scratch = await mkdtemp(join(tmpdir(), 'musescore-web-probe-'));
  try {
    const destination = join(scratch, 'roundtrip.mscx');
    const processResult = await runProcess(executablePath, exportArguments(input, destination));
    const output = await stat(destination).catch((error) => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    const after = createHash('sha256').update(await readFile(input)).digest('hex');
    return {
      ...processResult,
      outputExists: output?.isFile() ?? false,
      outputBytes: output?.size ?? 0,
      sourceUnchanged: before === after,
      sourceSha256: before,
      passed: processResult.exitCode === 0 && !!output?.isFile() && output.size > 0 && before === after,
    };
  } finally {
    // Only remove the generated child directory, never an input-derived path.
    if (resolve(dirname(scratch)) !== resolve(tmpdir())) throw new Error('Unexpected scratch directory');
    await rm(scratch, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [, , executable, source, ...extra] = process.argv;
  if (!executable || !source || extra.length) {
    console.error('Usage: npm run diagnose:score -- "path to MuseScore4.exe" "path to score.mscz"');
    process.exitCode = 2;
  } else {
    try {
      const result = await diagnoseScore(executable, source);
      console.log(JSON.stringify(result, null, 2));
      process.exitCode = result.passed ? 0 : 1;
    } catch {
      console.error('Score diagnostic could not run. Verify executable and score paths; no score text was logged.');
      process.exitCode = 1;
    }
  }
}
