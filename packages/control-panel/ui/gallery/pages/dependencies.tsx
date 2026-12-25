import { Dependencies, type DependencyRow } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

const rows: DependencyRow[] = [
  { id: 'native-deps', label: 'Core native libraries', state: 'missing', install: 'native-deps' },
  { group: 'toolchain', id: 'toolchain', title: 'Build tools', installLabel: 'Install', diagnostics: [], steps: [
    { id: 'cmake', label: 'CMake 3.21+', state: 'missing' }, { id: 'compiler', label: 'C++ build tools', state: 'missing' }, { id: 'sdk', label: 'Desktop SDK', state: 'missing' }] },
];

const frame = (state: string, height = 560) => ({ src: `/gallery/fixtures/install-dependencies.html?state=${state}`, height });

export default definePage({
  description: 'The checklist that installs the desktop build tools and libraries before a Rebuild.',
  usedIn: 'Desktop setup',
  variants: [
    { label: 'Missing', wide: true, frame: frame('missing') },
    { label: 'Partial', wide: true, frame: frame('partial') },
    { label: 'Installing', wide: true, frame: frame('installing') },
    { label: 'Elsewhere', wide: true, frame: frame('libraries-ready') },
    { label: 'Ready', wide: true, frame: frame('ready') },
    { label: 'Done', wide: true, frame: frame('complete') },
    { label: 'Failed', wide: true, frame: frame('failed') },
    { label: 'Restart', wide: true, frame: frame('restart') },
    { label: 'Blocked', wide: true, frame: frame('blocked') },
    { label: 'Offline', wide: true, frame: frame('connection') },
  ],
  usage: {
    import: "import { Dependencies } from '/design-system/composites/index.ts';",
    code: '<Dependencies rows={desktopChecklistRows(status)} onInstall={install} />',
    live: <Dependencies rows={rows} />,
  },
});
