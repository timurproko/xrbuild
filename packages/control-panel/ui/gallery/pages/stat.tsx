import { useEffect, useRef } from 'react';
import { showHeaderRates } from '/features/apps/header-rate-dock.tsx';
import { Stat, StatDock } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

// The app bar's frame rates, drawn by the app's own header-rate-dock.tsx into its dock.
function HeaderRates() {
  const dock = useRef<HTMLDivElement>(null);
  useEffect(() => {
    showHeaderRates(dock.current!, {
      page: { value: '60', tone: 'good', tooltip: 'Rendering' },
      hands: { value: '28', tone: 'warn', tooltip: 'Hand tracking rate' },
    });
  }, []);
  return <StatDock ref={dock} aria-label="Frame rates" />;
}

export default definePage({
  description: 'A number with its unit, tinted by how healthy it is.',
  usedIn: 'Header rates, Hands, Debug',
  variants: [
    { label: 'Header rates', node: <HeaderRates /> },
    { label: 'Milliseconds', node: <StatDock><Stat tone="warn" value="12" unit="ms" /></StatDock> },
    { label: 'Idle', node: <StatDock><Stat icon="hand" value="--" unit="fps" /></StatDock> },
    { label: 'Problem', node: <StatDock><Stat tone="bad" value="2" unit="errors" /></StatDock> },
  ],
  usage: {
    import: "import { Stat, StatDock } from '/design-system/components/index.ts';",
    code: '<StatDock><Stat tone="good" icon="screen" value="60" unit="fps" /></StatDock>',
    live: <StatDock><Stat tone="good" icon="screen" value="60" unit="fps" /></StatDock>,
  },
});
