import fs from 'node:fs/promises';
import path from 'node:path';

export const strictRuntime = { id: 'tracker-runtime', generation: 'accelerated-v1', program: 'engine.json' };
export const fallbackRuntime = { ...strictRuntime, generation: 'accelerated-with-fallback-v1' };

export async function writeConditionalRuntimePlugin(workspace: string) {
  const plugin = path.join(workspace, 'plugins', 'tracker');
  const manifest = {
    title: 'Example tracker', type: 'input', version: '1.0.0', advancedSettings: ['calibrationPath'],
    settings: [
      { key: 'library', label: 'Tracking library', section: 'Tracking', type: 'select', default: '2', options: [{ value: '1', label: '1.0.0' }, { value: '2', label: '2.0.0' }] },
      { key: 'engine', label: 'Model engine', type: 'select', default: 'standard', options: [{ value: 'standard', label: 'Standard' }, { value: 'accelerated', label: 'Accelerated' }] },
      { key: 'calibrationPath', label: 'Calibration data path', type: 'text', default: '' },
      { key: 'minCameras', label: 'Minimum cameras', section: 'Cameras', type: 'number', default: 0 },
    ],
    conditionalSettings: [
      { key: 'fallback', label: 'Use standard fallback', section: 'Tracking', type: 'boolean', default: false, shownWhen: { key: 'engine', equals: 'accelerated' } },
    ],
    deliveryVariants: {
      'accelerated-runtime': [{ when: { settings: { fallback: true } }, payload: 'package/with-fallback.json', runtime: fallbackRuntime }],
    },
  };
  async function write(relative: string, value: unknown) {
    const file = path.join(plugin, relative);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value));
  }
  await write('xrb-plugin.json', manifest);
  return { plugin, manifest, write };
}
