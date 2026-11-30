const esbuild = require('esbuild');

module.exports = {
  process(_sourceText, sourcePath) {
    const result = esbuild.buildSync({
      entryPoints: [sourcePath],
      format: 'cjs',
      target: 'node20',
      loader: { '.zdict': 'binary' },
      write: false,
    });
    return { code: result.outputFiles[0].text };
  },
};
