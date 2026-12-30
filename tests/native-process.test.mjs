import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exportArguments, runProcess } from '../scripts/native-process.mjs';

const scratchDirectories = [];
afterEach(async () => {
  for (const directory of scratchDirectories.splice(0)) {
    await rm(directory, { recursive: true, force: true });
  }
});

describe('native process invocation', () => {
  it('preserves spaces, parentheses and semicolons in separate native export arguments', async () => {
    const scratch = await mkdtemp(join(tmpdir(), 'musescore-cli-test-'));
    scratchDirectories.push(scratch);
    const log = join(scratch, 'args.json');
    const source = join(scratch, 'Scores (MS4)', 'Example; score.mscz');
    const destination = join(scratch, 'export with spaces.mscx');
    const args = exportArguments(source, destination);
    const result = await runProcess(process.execPath, [
      '-e',
      'require("node:fs").writeFileSync(process.argv[1], JSON.stringify(process.argv.slice(2)))',
      log,
      ...args,
    ]);
    expect(result.exitCode).toBe(0);
    expect(JSON.parse(await readFile(log, 'utf8'))).toEqual(['-o', destination, source]);
  });

  it('reports nonzero exit and output counts without returning score text', async () => {
    const result = await runProcess(process.execPath, [
      '-e',
      'console.error("private"); process.exit(7)',
    ]);
    expect(result.exitCode).toBe(7);
    expect(result.stderrBytes).toBeGreaterThan(0);
    expect(JSON.stringify(result)).not.toContain('private');
  });

  it('terminates a hung native process', async () => {
    const result = await runProcess(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
      timeout: 200,
    });
    expect(result.killed).toBe(true);
  });

  it('rejects a missing executable', async () => {
    await expect(
      runProcess(join(tmpdir(), 'nonexistent-musescore-web-executable'), []),
    ).rejects.toThrow('ENOENT');
  });
});
