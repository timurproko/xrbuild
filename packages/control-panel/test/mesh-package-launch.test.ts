import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handMeshDeclaration } from '../src/hand-mesh-contract.ts';
import { meshPackageLaunch, resolveMeshPackageArguments } from '../src/mesh-package-launch.ts';

const raw = { version: 2, id: 'surface', label: 'Surface', program: 'worker.exe', capabilities: [], settingsVersion: 1 };
const launch = (args: unknown[], cwd = '.') => ({ program: 'worker.exe', cwd, args });
const invalidPaths = ['../outside.bin', '..\\..\\outside.bin', 'models/../../outside.bin', 'models\\..\\outside.bin',
  '/outside.bin', '\\outside.bin', '//server/share/model.bin', '\\\\server\\share\\model.bin',
  'C:/author/model.bin', 'C:\\author\\model.bin', 'C:outside.bin', '\\\\?\\C:\\outside.bin',
  'https://example.test/model.bin', 'file:///outside.bin', 'models//weights.bin', './weights.bin', 'models/weights.bin.', 'NUL.bin'];

test('package launch rejects Windows and POSIX escapes in positional paths and flag values', () => {
  for (const value of invalidPaths) {
    for (const arg of [value, `--model=${value}`, { file: value }, { file: value, flag: '--model' }, { directory: value, flag: '--models' }]) {
      assert.throws(() => meshPackageLaunch(launch([arg])), /Invalid/, JSON.stringify(arg));
      assert.throws(() => handMeshDeclaration({ ...raw, packagePolicy: { version: 1, launch: launch([arg]) } }), /Invalid/);
    }
    assert.throws(() => meshPackageLaunch({ ...launch([]), cwd: value }), /Invalid/);
    assert.throws(() => meshPackageLaunch({ ...launch([]), program: value }), /Invalid/);
  }
});
test('path-looking strings cannot impersonate literal arguments or inline flag values', () => {
  for (const arg of ['service/missing.py', 'missing.bin', '--model=models/weights.bin', '--model=missing.bin', '--model=.', '--model=..', '-x=..\\outside', '--model="models/weights.bin"', '', ' --fast', '--fast\n']) {
    assert.throws(() => meshPackageLaunch(launch([arg])), /Invalid/);
    assert.throws(() => resolveMeshPackageArguments([arg], '.', ['worker.exe']), /Invalid/);
  }
  for (const arg of [{ file: 'worker.exe', directory: '.' }, { file: 'worker.exe', flag: '--model=../' }, { file: 'worker.exe', unknown: true }, { flag: '--model' }]) assert.throws(() => meshPackageLaunch(launch([arg])), /Invalid/);
});
test('typed file/directory operands bind to exact destination inventory relative to packaged cwd', () => {
  const inventory = ['worker.exe', 'service/boot.py', 'service/models/weights.bin', 'other/weights.bin'];
  const parsed = meshPackageLaunch(launch(['-u', { file: 'boot.py' }, '--models', { directory: 'models' }, { file: 'models/weights.bin', flag: '--model' }, '--quality=cpu', '0.5', '--', { directory: '.' }], 'service'));
  assert.deepEqual(resolveMeshPackageArguments(parsed.args, parsed.cwd, inventory), ['-u', 'boot.py', '--models', 'models', '--model=models/weights.bin', '--quality=cpu', '0.5', '--', '.']);
  for (const arg of [{ file: 'missing.py' }, { file: 'other/weights.bin', flag: '--model' }, { file: 'models' }, { directory: 'models/weights.bin' }, { directory: 'absent', flag: '--models' }, { file: 'Boot.py' }]) {
    assert.throws(() => resolveMeshPackageArguments([arg], 'service', inventory), /inventoried package closure/);
  }
  assert.throws(() => resolveMeshPackageArguments([], 'absent', inventory), /cwd is not inventoried/);
});
