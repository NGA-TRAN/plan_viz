#!/usr/bin/env node
'use strict';

const esbuild = require('esbuild');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

/** Shared esbuild options for bundling `plan_dump.zdict` as a Node 20+ compatible Uint8Array. */
const ZDICT_ESBUILD_OPTIONS = {
  format: 'cjs',
  target: 'node20',
  loader: { '.zdict': 'binary' },
};

function buildPlanDumpArtifacts() {
  // Emit as `plan_dump.zdict.js` so Node and bundlers resolve `require("./plan_dump.zdict")`
  // directly to it, and concurrent `tsc` runs never overwrite it with an unbundled stub.
  esbuild.buildSync({
    ...ZDICT_ESBUILD_OPTIONS,
    entryPoints: [path.join(ROOT, 'src/parsers/plan-dump/plan_dump.zdict')],
    outfile: path.join(ROOT, 'dist/parsers/plan-dump/plan_dump.zdict.js'),
  });
  esbuild.buildSync({
    entryPoints: [path.join(ROOT, 'src/parsers/plan-dump/zstd-loader.ts')],
    format: 'esm',
    target: 'node20',
    outfile: path.join(ROOT, 'dist/parsers/plan-dump/zstd-loader.browser.mjs'),
  });
}

module.exports = { ZDICT_ESBUILD_OPTIONS, buildPlanDumpArtifacts };

if (require.main === module) {
  buildPlanDumpArtifacts();
}
