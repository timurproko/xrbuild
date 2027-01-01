import { Badge, Count, Icon, type Tone } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const tone = (label: string, value: Tone) => ({ label, node: <Badge tone={value}>{label}</Badge> });

export default definePage({
  description: 'A small pill that names the state of one thing.',
  usedIn: 'Plugins, Builds, Jobs, Hands, Headset Run status',
  variants: [
    tone('Neutral', 'neutral'), tone('None', 'none'), tone('Ok', 'ok'), tone('Warn', 'warn'),
    { label: 'Soft warning', node: <Badge tone="warn" variant="soft">Unavailable</Badge> },
    { label: 'Action', node: <Badge action={{ run: () => {} }}>Refresh <Icon name="refresh" size="sm" /></Badge> },
    tone('Error', 'err'), tone('Rebuild', 'rebuild'), tone('Live', 'live'), tone('Run', 'run'),
    { label: 'Count', node: <h3 className="label">Archive <Count>6</Count></h3> },
  ],
  usage: {
    import: "import { Badge, Count } from '/design-system/components/index.ts';",
    code: '<Badge tone="ok">Ready</Badge>\n<h3 className="label">Archive <Count>{archived.length}</Count></h3>',
    live: <><Badge tone="ok">Ready</Badge><h3 className="label">Archive <Count>6</Count></h3></>,
  },
});
