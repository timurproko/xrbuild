// Neutral data only. No user store or proprietary archive is needed by these tests.
import { PREREQUISITE_LIMITS, type UserPrerequisite } from '../src/user-prerequisite.ts';
export const surfacePrerequisite = (): UserPrerequisite => ({ version: 1, id: 'surface-data',
  store: { knownFolder: 'localAppData', child: 'SurfaceData', schema: 'surface-store', version: 1, compatibility: 'cpu-one' },
  texts: { title: 'Install prerequisites', status: 'Choose a local archive. It stays on this computer.', fileLabel: 'Surface archive', chooseLabel: 'Choose file…' },
  accept: ['.zip'], check: { version: 1, program: 'engine/tool.exe', cwd: 'engine', args: ['--check', { capability: 'user-store' }] },
  install: { version: 1, program: 'engine/tool.exe', cwd: 'engine', args: ['--convert', { capability: 'input-file' }, { capability: 'user-store' }, { capability: 'scratch' }] },
  limits: { ...PREREQUISITE_LIMITS } });
