import { Spinner } from '/design-system/components/index.ts';
import { LoadingStatus, ReloadingItems } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A turning ring that shows work in progress.',
  usedIn: 'Dialogs, Saving, Workflow card',
  variants: [
    { label: 'Accent', node: <Spinner accent label="Loading" /> },
    { label: 'Small', node: <Spinner size="sm" /> },
    { label: 'Loading card', node: <div className="ds-loading-card" role="status" aria-label="Loading" style={{ position: 'static', transform: 'none', width: '100%' }}><LoadingStatus /></div> },
    { label: 'Reloading', node: <footer className="ds-status-bar" style={{ position: 'static', width: '100%' }}><ReloadingItems label="Reloading" /></footer> },
  ],
  usage: {
    import: "import { Spinner } from '/design-system/components/index.ts';\nimport { LoadingStatus, ReloadingItems } from '/design-system/composites/index.ts';",
    code: '<Spinner size="sm" accent label="Saving" />\n// The page Loading card and the status bar\'s Reloading item draw their spinner with <LoadingStatus /> and <ReloadingItems label="Reloading" />',
    live: <Spinner size="sm" accent label="Saving" />,
  },
});
