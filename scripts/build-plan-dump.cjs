#!/usr/bin/env node
'use strict';

const esbuild = require('esbuild');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

esbuild.buildSync({
  entryPoints: [path.join(ROOT, 'src/parsers/plan-dump/zstd-loader.ts')],
  format: 'esm',
  target: 'node20',
  outfile: path.join(ROOT, 'dist/parsers/plan-dump/zstd-loader.browser.mjs'),
});
