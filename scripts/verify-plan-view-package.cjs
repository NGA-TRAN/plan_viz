#!/usr/bin/env node
// Build first. Check a real local archive without installing or publishing anything.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-viz-package-'));
const consumer = path.join(directory, 'consumer');
function run(command, args, cwd = root) {
  return execFileSync(command, args, { cwd, encoding: 'utf8', stdio: 'pipe' });
}

(async () => {
  const [archive] = JSON.parse(run('npm', ['pack', '--ignore-scripts', '--json',
    '--cache', path.join(directory, 'npm-cache'), '--pack-destination', directory]));
  const files = archive.files.map(file => file.path);
  for (const required of ['dist/index.js', 'dist/index.d.ts', 'dist/parser.js', 'dist/parser.d.ts', 'docs/PLAN_VIEWS.md',
    'docs/PLAN_VISUALIZER_INTEGRATION.md', 'CHANGELOG.md', 'samples/README.md',
    'samples/single-node-metrics.sql', 'samples/distributed-metrics.sql']) assert(files.includes(required), 'Missing packaged file: ' + required);
  assert(!files.some(file => /^(tmp|tests|src)\//.test(file) || /(__tests__|\.test\.|\.spec\.)/.test(file)), 'Development inputs leaked into the package');
  const installed = path.join(consumer, 'node_modules', 'plan-viz');
  fs.mkdirSync(installed, { recursive: true });
  run('tar', ['-xzf', path.join(directory, archive.filename), '--strip-components=1', '-C', installed]);
  // The zstd dictionary ships once, in JavaScript; a literal-typed export would copy it into declarations.
  const dictionaryPrefix = fs.readFileSync(path.join(root, 'src/parsers/plan-dump/plan_dump.zdict')).toString('base64').slice(0, 256);
  const dictionaryDeclarations = files.filter(file => file.endsWith('.d.ts')
    && fs.readFileSync(path.join(installed, file), 'utf8').includes(dictionaryPrefix));
  assert.deepEqual(dictionaryDeclarations, [], 'Declarations embed the plan-dump dictionary');
  // Reuse the already installed runtime dependencies; no network or dependency upgrade.
  for (const dep of Object.keys(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).dependencies || {})) {
    const scope = dep.startsWith('@') ? dep.split('/')[0] : dep;
    const target = path.join(consumer, 'node_modules', scope);
    if (!fs.existsSync(target)) {
      fs.symlinkSync(path.join(root, 'node_modules', scope), target, 'dir');
    }
  }

  const guide = fs.readFileSync(path.join(installed, 'docs/PLAN_VISUALIZER_INTEGRATION.md'), 'utf8');
  const example = guide.match(/```ts\n([\s\S]*?)\n```/);
  assert(example, 'Missing integration example');
  const parserExample = `
import { parsePhysicalPlanStrict, type PhysicalPlanNode, type ParseDiagnostic } from 'plan-viz/parser';
const parsed = parsePhysicalPlanStrict('EmptyExec');
const nodeOrError: PhysicalPlanNode | ParseDiagnostic = parsed.ok ? parsed.root : parsed.diagnostics[0];
void nodeOrError;
`;
  fs.writeFileSync(path.join(consumer, 'consumer.ts'), example[1] + parserExample + `
if (false) {
  void convertPlanView('EmptyExec', { metrics: { display: 'heatmap', metric: 'elapsed_compute', palette: 'spectrum' } });
  const spectrum = getPlanViewCapabilities().palettes.find(palette => palette.id === 'spectrum');
  const stop = spectrum?.positiveStops?.[0];
  const position: number | undefined = stop?.position;
  const color: string | undefined = stop?.color;
  void [position, color];
  // @ts-expect-error Off requests must not carry a selected metric.
  void convertPlanView('EmptyExec', { metrics: { display: 'off', metric: 'output_rows' } });
  // @ts-expect-error Labels requests must not carry a palette.
  void convertPlanView('EmptyExec', { metrics: { display: 'labels', metric: 'output_rows', palette: 'orange' } });
}
`);
  run(process.execPath, [require.resolve('typescript/bin/tsc'), '--noEmit', '--strict', '--target', 'ES2022',
    '--module', 'Node16', '--moduleResolution', 'Node16', '--lib', 'ES2022,DOM',
    '--typeRoots', path.join(root, 'node_modules/@types'), '--types', 'node', 'consumer.ts'], consumer);
  // Node10 resolution ignores `exports`, so subpath declarations must also resolve without it.
  fs.writeFileSync(path.join(consumer, 'node10-consumer.ts'), `import { convertPlanToExcalidraw } from 'plan-viz';
import { decodePlanDumpToText, initPlanDumpDecoder, isPlanDump } from 'plan-viz/plan-dump';
export const api = [convertPlanToExcalidraw, decodePlanDumpToText, initPlanDumpDecoder, isPlanDump];
` + parserExample);
  run(process.execPath, [require.resolve('typescript/bin/tsc'), '--noEmit', '--strict', '--target', 'ES2022',
    '--module', 'CommonJS', '--moduleResolution', 'Node10', '--lib', 'ES2022,DOM',
    '--typeRoots', path.join(root, 'node_modules/@types'), '--types', 'node', 'node10-consumer.ts'], consumer);

  run(process.execPath, ['-e', `
    const assert = require('node:assert/strict');
    const fs = require('node:fs');
    const path = require('node:path');
    const api = require('plan-viz');
    const { parsePhysicalPlanStrict } = require('plan-viz/parser');
    assert.equal(parsePhysicalPlanStrict('EmptyExec\\nEmptyExec').root, null);
    assert.equal(api.parsePhysicalPlanStrict, undefined);
    (async () => {
      const input = 'ProjectionExec: expr=[x@0 as x], metrics=[elapsed_compute=0ns]\\n  EmptyExec, metrics=[elapsed_compute=2ms]';
      const ordinary = await api.convertPlanView(input);
      assert.deepEqual(ordinary.scene, api.convertPlanToExcalidraw(input));
      const colored = await api.convertPlanView(input, { metrics: { display: 'heatmap', metric: 'elapsed_compute' } });
      assert.equal(colored.metrics.cohorts[0].ranking.find(r => r.value.decimal === '0').color, '#ffffff');
      const missing = await api.analyzePlan('EmptyExec', { metrics: { display: 'heatmap', metric: 'elapsed_compute' } });
      assert.equal(missing.metrics.status, 'not-reported');
      const inspected = await api.inspectPlan(input);
      assert.equal(inspected.status, 'ready');
      const palettes = api.getPlanViewCapabilities().palettes;
      assert.deepEqual(palettes.map(p => p.id), ['orange', 'blue', 'purple', 'spectrum']);
      assert(palettes.every(p => p.zero === '#ffffff'));
      assert.deepEqual(palettes.find(p => p.id === 'spectrum').positiveStops, [
        { position: 0, color: '#8db8f2' }, { position: .2, color: '#64cdd0' },
        { position: .4, color: '#7fd18c' }, { position: .6, color: '#ead568' },
        { position: .8, color: '#f5b65f' }, { position: 1, color: '#ed8075' },
      ]);
      const packageRoot = path.dirname(require.resolve('plan-viz/package.json'));
      for (const kind of ['single-node', 'distributed']) {
        const sample = fs.readFileSync(path.join(packageRoot, 'samples', kind + '-metrics.sql'), 'utf8');
        const baseline = await api.convertPlanView(sample);
        assert.deepEqual(baseline.scene, api.convertPlanToExcalidraw(sample));
        assert.equal(baseline.inspection.document.kind, kind === 'single-node' ? 'single' : 'distributed');
        const interpretation = { metricProfile: 'datafusion-7865139',
          exportProfile: 'distributed-b32ee66', operatorProfile: 'datafusion-physical-7865139' };
        for (const metric of ['elapsed_compute', 'output_rows']) {
          const view = await api.convertPlanView(sample, { interpretation, metrics: { display: 'heatmap', metric }, structure: 'explain' });
          assert.equal(view.metrics.status, 'ready', kind + ': ' + metric);
          assert.deepEqual(view.diagnostics, []);
          assert(view.structure.findings.length > 0);
          if (kind === 'distributed') {
            const ranking = view.metrics.cohorts[0].ranking;
            assert(ranking.every(entry => entry.owner.kind === 'instance'));
            assert(ranking.some(entry => entry.value.decimal === '0' && entry.color === '#ffffff'));
          }
        }
        for (const palette of ['blue', 'purple', 'spectrum']) {
          const view = await api.convertPlanView(sample, { interpretation, distributed: { workerDisplay: 'all' },
            metrics: { display: 'heatmap', metric: 'elapsed_compute', palette } });
          assert.equal(view.metrics.status, 'ready');
          const ranking = view.metrics.cohorts.find(cohort => cohort.cohort.id === view.metrics.selectedCohort).ranking;
          assert(ranking.some(entry => entry.value.decimal === '0'));
          for (const entry of ranking) {
            assert.equal(entry.color === '#ffffff', entry.value.decimal === '0');
            const ref = view.renderIndex.find(ref => ref.status === 'visible' && ref.sourceId === entry.owner.sourceId &&
              (entry.owner.kind === 'instance' ? ref.instanceId === entry.owner.instanceId : ref.instanceId === null));
            assert(ref, kind + ': missing visible metric owner');
            const body = view.scene.elements.find(element => ref.elementIds.includes(element.id));
            assert.equal(body.backgroundColor, entry.color, kind + ': operator body must match its ranked color');
          }
          if (palette === 'spectrum') assert.equal(ranking[0].color, '#ed8075');
        }
        const withoutProfile = await api.analyzePlan(sample, { metrics: { display: 'heatmap', metric: 'output_rows' } });
        assert.equal(withoutProfile.metrics.status, 'incomparable');
      }
    })().catch(error => { console.error(error); process.exitCode = 1; });
  `], consumer);
  run(process.execPath, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { inspectPlan, analyzePlan, convertPlanView, getPlanViewCapabilities } from 'plan-viz';
    import { parsePhysicalPlanStrict } from 'plan-viz/parser';
    assert.deepEqual(parsePhysicalPlanStrict('EmptyExec, metrics=[]').root.metrics, []);
    assert.equal((await inspectPlan('EmptyExec')).status, 'ready');
    assert.equal((await analyzePlan('EmptyExec')).metrics.status, 'off');
    assert((await convertPlanView('EmptyExec')).scene.elements.length > 0);
    assert.equal(getPlanViewCapabilities().schemaVersion, 1);
    const spectrum = await convertPlanView('EmptyExec, metrics=[elapsed_compute=1ms]', {
      metrics: { display: 'heatmap', metric: 'elapsed_compute', palette: 'spectrum' },
    });
    assert.equal(spectrum.metrics.cohorts[0].ranking[0].color, '#ed8075');
  `], consumer);
  const capabilities = JSON.parse(run(process.execPath, [path.join(installed, 'dist/cli.js'), '--capabilities'], consumer));
  assert.equal(capabilities.schemaVersion, 1);
  assert(capabilities.palettes.every(p => p.zero === '#ffffff'));
  for (const kind of ['single-node', 'distributed']) {
    const output = path.join(consumer, kind + '.excalidraw');
    run(process.execPath, [path.join(installed, 'dist/cli.js'), '-i',
      path.join(installed, 'samples', kind + '-metrics.sql'), '--metric-display', 'heatmap',
      '--metric', 'output_rows', '--palette', 'spectrum', '--metric-profile', 'datafusion-7865139',
      '--export-profile', 'distributed-b32ee66', '-o', output], consumer);
    const scene = JSON.parse(fs.readFileSync(output, 'utf8'));
    const hottest = scene.elements.find(element => element.type === 'text' && element.text.startsWith('DataSourceExec'));
    assert(hottest?.containerId, kind + ': missing source operator label');
    assert(scene.elements.some(element => element.backgroundColor === '#ed8075' &&
      scene.elements.some(label => label.type === 'text' && label.text.startsWith('DataSourceExec') && label.containerId === element.id)),
    kind + ': Spectrum CLI did not color the hottest source operator');
  }
  const defaultBrowser = await require('esbuild').build({ stdin: { contents: 'import * as api from "plan-viz"; globalThis.planViz = api;',
    resolveDir: consumer }, bundle: true, minify: true, write: false, platform: 'browser', format: 'iife', logLevel: 'silent' });
  assert(defaultBrowser.outputFiles[0].contents.length < 230 * 1024,
    'Default browser bundle unexpectedly grew (plan-dump should stay opt-in): ' + defaultBrowser.outputFiles[0].contents.length);

  // Verify the opt-in `plan-viz/plan-dump` browser IIFE bundle initializes, rejects cleanly on
  // missing/404 WASM, retries with hosted `zstd.wasm`, and decodes a plan dump at runtime.
  const dumpBrowser = await require('esbuild').build({
    stdin: { contents: 'import * as api from "plan-viz"; import * as pd from "plan-viz/plan-dump"; globalThis.planViz = api; globalThis.planDump = pd;',
      resolveDir: consumer },
    bundle: true, write: false, platform: 'browser', format: 'iife', logLevel: 'silent',
  });
  const http = require('node:http');
  const vm = require('node:vm');
  const parserBrowser = await require('esbuild').build({
    stdin: { contents: 'import { parsePhysicalPlanStrict } from "plan-viz/parser"; globalThis.parse = parsePhysicalPlanStrict;',
      resolveDir: consumer },
    bundle: true, write: false, platform: 'browser', format: 'iife', metafile: true,
  });
  for (const file of Object.keys(parserBrowser.metafile.inputs)) {
    assert(file === '<stdin>' || /plan-viz\/dist\/(parser|parsers\/(strict-operator|plan-text))\.js$/.test(file),
      'Unexpected parser browser dependency: ' + file);
  }
  const worker = {};
  vm.runInNewContext(parserBrowser.outputFiles[0].text, worker);
  const sample = fs.readFileSync(path.join(installed, 'samples/single-node-metrics.sql'), 'utf8');
  const parsed = structuredClone(worker.parse(sample));
  assert.deepEqual(parsed.diagnostics, []);
  assert.equal(parsed.root.metrics[0].name, 'elapsed_compute');
  assert.equal(parsed.root.children[0].operator, 'ProjectionExec');
  const wasmBytes = fs.readFileSync(path.join(installed, 'dist/parsers/plan-dump/zstd.wasm'));
  const sampleDump = fs.readFileSync(path.join(root, 'tests/plan-dump/single-node/input.dump'), 'utf8').trim();
  const wasmServer = http.createServer((req, res) => {
    if (req.url === '/zstd.wasm') {
      res.writeHead(200, { 'content-type': 'application/wasm' });
      res.end(wasmBytes);
    } else {
      res.writeHead(404);
      res.end('Not found');
    }
  });
  await new Promise(resolve => wasmServer.listen(0, '127.0.0.1', resolve));
  try {
    const baseUrl = 'http://127.0.0.1:' + wasmServer.address().port;
    const sandbox = {
      console, fetch, URL, WebAssembly, atob, TextDecoder, TextEncoder,
      Uint8Array, Int8Array, Int16Array, Int32Array, Uint16Array, Uint32Array, Float64Array, DataView, ArrayBuffer,
      Map, Set, Promise, Error, TypeError, RangeError, BigInt, Number, Math, JSON, Object, Array, RegExp, String,
      setTimeout, clearTimeout,
    };
    sandbox.globalThis = sandbox;
    sandbox.self = sandbox;
    vm.runInNewContext(dumpBrowser.outputFiles[0].text, sandbox);
    await assert.rejects(() => sandbox.planDump.initPlanDumpDecoder(), /pass the hosted zstd\.wasm URL/);
    await assert.rejects(() => sandbox.planDump.initPlanDumpDecoder(baseUrl + '/missing.wasm'), /HTTP 404/);
    await sandbox.planDump.initPlanDumpDecoder(baseUrl + '/zstd.wasm');
    const decodedText = await sandbox.planDump.decodePlanDumpToText(sampleDump);
    assert(decodedText.includes('ProjectionExec:'), 'Browser bundle failed to decode plan dump');
    const dumpScene = sandbox.planViz.convertPlanToExcalidraw(sampleDump);
    assert(dumpScene.elements.length > 0, 'Browser bundle failed to convert decoded plan dump');
  } finally {
    wasmServer.close();
  }
  const report = { directory, packageVersion: archive.version, fileCount: files.length,
    packagedDocs: true, packagedSamples: true, sampleDefaultParity: true, sampleMetricProfiles: true,
    guideTypecheck: true, node10Typecheck: true, runtimeApi: true, esmImport: true, cli: true, sampleCli: true, spectrum: true,
    whiteZeroPalettes: true, operatorFills: true, browserBundle: true, planDumpBrowserRuntime: true,
    declarationsExcludeDictionary: true, strictParserBrowserRuntime: true };
  fs.writeFileSync(path.join(directory, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
})().catch(error => { console.error('Package check failed; artifacts: ' + directory, error); process.exitCode = 1; });
