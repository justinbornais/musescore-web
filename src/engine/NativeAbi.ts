/** Minimal Emscripten surface; confined to the worker adapter. */
export interface NativeModule {
  readonly HEAPU8: Uint8Array;
  _malloc(bytes: number): number;
  _free(pointer: number): void;
  ccall(name: string, result: 'number', types: 'number'[], args: number[]): number;
}

type ExportName = 'mw_info' | 'mw_open' | 'mw_dispatch' | 'mw_export' | 'mw_close';

export class NativeAbiFault extends Error {
  readonly code = 'ENGINE_CRASH';
  constructor() {
    super('The native engine returned an invalid result. Reopen the document.');
  }
}

/** Handles transport only. A fault permanently poisons this module instance. */
export class NativeAbi {
  private failed = false;
  constructor(private readonly module: NativeModule) {}

  call(
    name: ExportName,
    leadingArguments: readonly number[],
    buffers: readonly Uint8Array[] = [],
    maxResultBytes = 32 * 1024 * 1024,
  ): Uint8Array {
    if (this.failed) throw new NativeAbiFault();
    if (
      !Number.isSafeInteger(maxResultBytes) ||
      maxResultBytes < 0 ||
      maxResultBytes > 100 * 1024 * 1024 ||
      leadingArguments.some(
        (value) => !Number.isInteger(value) || value < 0 || value > 0xffffffff,
      ) ||
      buffers.some((value) => value.byteLength > 20 * 1024 * 1024)
    )
      throw new RangeError('Invalid native transport arguments');

    const allocated: number[] = [];
    let resultPointer: number | null = null;
    let heapUnsafe = false;
    let output: Uint8Array | undefined;
    try {
      const args = [...leadingArguments];
      for (const buffer of buffers) {
        const pointer = this.module._malloc(Math.max(1, buffer.byteLength));
        if (!this.range(pointer, Math.max(1, buffer.byteLength))) {
          heapUnsafe = true;
          throw new NativeAbiFault();
        }
        allocated.push(pointer);
        // malloc may have grown memory: always obtain the current heap view.
        this.module.HEAPU8.set(buffer, pointer);
        args.push(pointer, buffer.byteLength);
      }
      let pointer: number;
      try {
        pointer = this.module.ccall(
          name,
          'number',
          args.map(() => 'number'),
          args,
        );
      } catch {
        heapUnsafe = true;
        throw new NativeAbiFault();
      }
      if (!this.range(pointer, 8) || allocated.includes(pointer)) {
        heapUnsafe = true;
        throw new NativeAbiFault();
      }
      const heap = this.module.HEAPU8;
      const header = new DataView(heap.buffer, heap.byteOffset + pointer, 8);
      const code = header.getInt32(0, true);
      const length = header.getUint32(4, true);
      if (length > maxResultBytes || !this.range(pointer, 8 + length)) {
        heapUnsafe = true;
        throw new NativeAbiFault();
      }
      resultPointer = pointer;
      // Until project error Ret codes are verified, unknown transport codes are fatal.
      // Ordinary domain errors belong in validated success-transport dispatch JSON.
      if (code !== 0) throw new NativeAbiFault();
      output = heap.slice(pointer + 8, pointer + 8 + length);
    } catch (error) {
      if (!(error instanceof NativeAbiFault)) heapUnsafe = true;
      this.failed = true;
    } finally {
      // Never call back into a heap after a trap or malformed pointer/header.
      // The worker owner must terminate a poisoned module to reclaim it.
      if (!heapUnsafe) {
        try {
          if (resultPointer !== null) this.module._free(resultPointer);
          for (const pointer of allocated.reverse()) this.module._free(pointer);
        } catch {
          this.failed = true;
        }
      }
    }
    if (this.failed || output === undefined) throw new NativeAbiFault();
    return output;
  }

  json<T>(
    name: ExportName,
    args: readonly number[],
    buffers: readonly Uint8Array[],
    validate: (value: unknown) => value is T,
  ): T {
    const bytes = this.call(name, args, buffers);
    try {
      const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      if (!validate(value)) throw new NativeAbiFault();
      return value;
    } catch {
      this.failed = true;
      throw new NativeAbiFault();
    }
  }

  private range(pointer: number, length: number): boolean {
    const size = this.module.HEAPU8.byteLength;
    return (
      Number.isInteger(pointer) &&
      pointer > 0 &&
      pointer <= size &&
      Number.isSafeInteger(length) &&
      length >= 0 &&
      length <= size - pointer
    );
  }
}
