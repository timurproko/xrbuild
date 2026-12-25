import { Stat } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A number with its unit, tinted by how healthy it is.',
  usedIn: 'Header rates, Hands, Debug',
  variants: [
    { label: 'FPS', node: <div className="stats-dock"><Stat tone="good" icon="screen" value="60" unit="fps" /></div> },
    { label: 'Milliseconds', node: <div className="stats-dock"><Stat tone="warn" value="12" unit="ms" /></div> },
    { label: 'Idle', node: <div className="stats-dock"><Stat icon="hand" value="--" unit="fps" /></div> },
    { label: 'Problem', node: <div className="stats-dock"><Stat tone="bad" value="2" unit="errors" /></div> },
  ],
  usage: {
    import: "import { Stat } from '/design-system/components/index.ts';",
    code: '<Stat tone="good" icon="screen" value="60" unit="fps" />',
    live: <div className="stats-dock"><Stat tone="good" icon="screen" value="60" unit="fps" /></div>,
  },
});
