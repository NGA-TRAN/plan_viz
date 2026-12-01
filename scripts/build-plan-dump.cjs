#!/usr/bin/env node
'use strict';

const esbuild = require('esbuild');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const zstdWebDir = path.join(ROOT, 'node_modules/@bokuweb/zstd-wasm/dist/web');
const distDir = path.join(ROOT, 'dist/parsers/plan-dump');

fs.mkdirSync(distDir, { recursive: true });

// Bundle the browser zstd loader against `@bokuweb/zstd-wasm/dist/web/*` directly so it
// bypasses `index.web.js`'s unconditional `new URL("./zstd.wasm", import.meta.url)` and
// hanging `waitInitialized()`.
esbuild.buildSync({
  entryPoints: [path.join(ROOT, 'src/parsers/plan-dump/zstd-loader.browser.ts')],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  alias: {
    __zstd_wasm_web_module__: path.join(zstdWebDir, 'module.js'),
    __zstd_wasm_web_dict__: path.join(zstdWebDir, 'simple/decompress_using_dict.js'),
  },
  outfile: path.join(distDir, 'zstd-loader.browser.mjs'),
});

// Ship `zstd.wasm` alongside `dist/` so browser integrators can host or import `plan-viz/zstd.wasm`.
fs.copyFileSync(path.join(zstdWebDir, 'zstd.wasm'), path.join(distDir, 'zstd.wasm'));
