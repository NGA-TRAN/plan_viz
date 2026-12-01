/**
 * Node.js loader for `@bokuweb/zstd-wasm` that supports an explicit `wasmPath`,
 * validates the WASM bytes, and rejects cleanly on load/abort failures instead
 * of hanging on `waitInitialized()`.
 *
 * In browser builds, `package.json`'s `"browser"` field remaps this module to
 * `dist/parsers/plan-dump/zstd-loader.browser.mjs`.
 */

import * as fs from 'node:fs/promises';
import * as path from 'node:path';

interface ZstdWasmModule {
  init: (buf: Uint8Array) => void;
  onRuntimeInitialized?: () => void;
  onAbort?: (reason: unknown) => void;
}

interface ZstdDictHelpers {
  createDCtx: () => number;
  decompressUsingDict: (dctx: number, buf: Uint8Array, dict: Uint8Array) => Uint8Array;
}

const zstdEntryDir = path.dirname(require.resolve('@bokuweb/zstd-wasm'));
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { Module } = require(path.resolve(zstdEntryDir, 'module.js')) as { Module: ZstdWasmModule };
// eslint-disable-next-line @typescript-eslint/no-var-requires
const dictHelpers = require(path.resolve(zstdEntryDir, 'simple/decompress_using_dict.js')) as ZstdDictHelpers;

export const createDCtx = dictHelpers.createDCtx;
export const decompressUsingDict = dictHelpers.decompressUsingDict;

export async function init(wasmPath?: string): Promise<void> {
  const resolvedPath = wasmPath ?? path.resolve(zstdEntryDir, 'zstd.wasm');
  let raw: Buffer;
  try {
    raw = await fs.readFile(resolvedPath);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to read zstd WASM binary at "${resolvedPath}": ${detail}`);
  }
  const bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  const wasm = (globalThis as unknown as { WebAssembly?: { validate?: (b: Uint8Array) => boolean } }).WebAssembly;
  if (wasm?.validate && !wasm.validate(bytes)) {
    throw new Error(`Invalid zstd WASM binary at "${resolvedPath}"`);
  }
  await new Promise<void>((resolve, reject) => {
    Module.onRuntimeInitialized = () => resolve();
    Module.onAbort = (reason: unknown) => {
      reject(new Error(`Failed to initialize zstd WASM runtime: ${String(reason)}`));
    };
    try {
      Module.init(bytes);
    } catch (error) {
      reject(error);
    }
  });
}
