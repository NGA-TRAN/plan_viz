const esbuild = require('esbuild');

module.exports = {
  process(_sourceText, sourcePath) {
    const result = esbuild.buildSync({
      entryPoints: [sourcePath],
      format: 'cjs',
      loader: { '.zdict': 'binary' },
      write: false,
    });
    return { code: result.outputFiles[0].text };
  },
};
