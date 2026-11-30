'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const esbuild = require('esbuild');
const { ZDICT_ESBUILD_OPTIONS } = require('./scripts/build-plan-dump.cjs');

const TRANSFORMER_SOURCE = fs.readFileSync(__filename, 'utf8');
const OPTIONS_KEY = JSON.stringify(ZDICT_ESBUILD_OPTIONS);

module.exports = {
  getCacheKey(sourceText, sourcePath, options) {
    return crypto
      .createHash('sha256')
      .update(TRANSFORMER_SOURCE)
      .update('\0')
      .update(OPTIONS_KEY)
      .update('\0')
      .update(sourcePath)
      .update('\0')
      .update(sourceText)
      .update('\0')
      .update(options?.configString ?? '')
      .digest('hex');
  },
  process(_sourceText, sourcePath) {
    const result = esbuild.buildSync({
      ...ZDICT_ESBUILD_OPTIONS,
      entryPoints: [sourcePath],
      write: false,
    });
    return { code: result.outputFiles[0].text };
  },
};
