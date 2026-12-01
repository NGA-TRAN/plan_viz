import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { webcrypto } from 'node:crypto';
import { convertPlanView, PlanViewOptions } from '../src';
import { decodePlanDumpToText, initPlanDumpDecoder } from '../src/plan-dump';
import { assertTextBindings } from '../src/generators/__tests__/utils/text-binding-assertions';

beforeAll(async () => {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
  await initPlanDumpDecoder();
});

const root = join(__dirname, 'plan-dump');
for (const name of readdirSync(root).filter((n) => !n.endsWith('.md'))) {
  const directory = join(root, name);
  const dump = readFileSync(join(directory, 'input.dump'), 'utf8');
  const manifest: { views: Record<string, PlanViewOptions> } = JSON.parse(
    readFileSync(join(directory, 'case.json'), 'utf8')
  );
  test(name + ': all expected scenes are paired', () => {
    expect(Object.keys(manifest.views)).toContain('default');
    const scenes = readdirSync(join(directory, 'expected')).filter((f) => f.endsWith('.excalidraw')).sort();
    expect(scenes).toEqual(Object.keys(manifest.views).map((v) => v + '.excalidraw').sort());
  });
  const expectedTextPath = join(directory, 'expected', 'plan.txt');
  if (existsSync(expectedTextPath)) {
    test(name + ': decoded text plan matches expected', async () => {
      const actual = await decodePlanDumpToText(dump);
      expect(actual + '\n').toBe(readFileSync(expectedTextPath, 'utf8'));
    });
  }
  for (const [view, options] of Object.entries(manifest.views)) {
    test(name + '/' + view + ': exact expected scene and bindings', async () => {
      const result = await convertPlanView(dump, options);
      assertTextBindings(result.scene.elements);
      expect(JSON.parse(JSON.stringify(result.scene))).toEqual(
        JSON.parse(readFileSync(join(directory, 'expected', view + '.excalidraw'), 'utf8'))
      );
    });
  }
}
