/**
 * Isolates the `@bokuweb/zstd-wasm` import so `package.json`'s `"browser"` field can
 * remap this module to an ESM `.mjs` copy for browser bundlers.
 *
 * `@bokuweb/zstd-wasm` lists `"require"` before `"browser"` in its `"exports"` map,
 * so a CommonJS `require("@bokuweb/zstd-wasm")` would otherwise pull in `index.node.js`
 * (`fs/promises`, `path`) under `esbuild --platform=browser`.
 */
export { createDCtx, decompressUsingDict, init } from '@bokuweb/zstd-wasm';
