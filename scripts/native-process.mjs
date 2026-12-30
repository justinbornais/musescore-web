import { execFile } from 'node:child_process';

/** Run an executable with distinct arguments. Never pass paths through a shell. */
export function runProcess(executable, args, { timeout = 45_000 } = {}) {
  return new Promise((resolve, reject) => {
    execFile(
      executable,
      args,
      { shell: false, windowsHide: true, timeout, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        // Report counts only: native metadata/logs can contain score text.
        const result = {
          exitCode: error ? (typeof error.code === 'number' ? error.code : null) : 0,
          signal: error?.signal ?? null,
          killed: error?.killed ?? false,
          stdoutBytes: Buffer.byteLength(stdout),
          stderrBytes: Buffer.byteLength(stderr),
        };
        if (error && typeof error.code === 'string') {
          reject(new Error(`Native process failed: ${error.code}`));
        } else {
          resolve(result);
        }
      },
    );
  });
}

export function exportArguments(source, destination) {
  return ['-o', destination, source];
}
