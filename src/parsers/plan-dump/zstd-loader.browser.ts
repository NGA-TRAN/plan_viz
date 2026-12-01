/**
 * Browser loader for `@bokuweb/zstd-wasm` bundled by `scripts/build-plan-dump.cjs`
 * into `dist/parsers/plan-dump/zstd-loader.browser.mjs`.
 *
 * Works in both ESM and IIFE browser bundles:
 * - When `wasmPath` is provided, fetches that URL directly (never touches `import.meta.url`).
 * - When `wasmPath` is omitted, resolves `./zstd.wasm` relative to `import.meta.url` if
 *   available (ESM bundles), or rejects with a clear message in IIFE bundles.
 * - Validates HTTP status and WASM bytes and rejects on abort instead of hanging.
 */

// Resolved to `@bokuweb/zstd-wasm/dist/web/*` by `scripts/build-plan-dump.cjs`.
import { Module } from '__zstd_wasm_web_module__';
export { createDCtx, decompressUsingDict } from '__zstd_wasm_web_dict__';

function resolveDefaultWasmUrl(): string {
  const metaUrl = typeof import.meta === 'object' && import.meta ?
    (import.meta as { url?: string }).url :
    undefined;
  if (typeof metaUrl === 'string' && metaUrl.length > 0) {
    try {
      return new URL('./zstd.wasm', metaUrl).href;
    } catch {
      // Fall through to explicit error below.
    }
  }
  throw new Error(
    'Plan dump WASM URL could not be resolved automatically in this bundle format; pass the hosted zstd.wasm URL to initPlanDumpDecoder(wasmUrl).'
  );
}

export async function init(wasmPath?: string): Promise<void> {
  const url = wasmPath ?? resolveDefaultWasmUrl();
  let response: Response;
  try {
    response = await fetch(url, { credentials: 'same-origin' });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to fetch zstd WASM binary from "${url}": ${detail}`);
  }
  if (!response.ok) {
    throw new Error(`Failed to fetch zstd WASM binary from "${url}": HTTP ${response.status}`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!WebAssembly.validate(bytes)) {
    throw new Error(`Invalid zstd WASM binary fetched from "${url}"`);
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
