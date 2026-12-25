import { Badge, type Tone } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const tone = (label: string, value: Tone) => ({ label, node: <Badge tone={value}>{label}</Badge> });

const chips = <span className="row"><span className="chip good">Success</span><span className="chip warn">Warning</span><span className="chip bad">Error</span><span className="chip rebuild">Rebuild available</span><span className="chip update">Update available</span></span>;

export default definePage({
  description: 'A small pill that names the state of one thing.',
  usedIn: 'Plugins, Builds, Jobs, Hands, Headset Run status',
  variants: [
    tone('Neutral', 'neutral'), tone('None', 'none'), tone('Ok', 'ok'), tone('Warn', 'warn'), tone('Error', 'err'), tone('Rebuild', 'rebuild'), tone('Live', 'live'), tone('Run', 'run'),
    { label: 'Chips', plain: true, wide: true, node: chips },
  ],
  usage: {
    import: "import { Badge } from '/design-system/components/index.ts';",
    code: '<Badge tone="ok">Ready</Badge>',
    live: <Badge tone="ok">Ready</Badge>,
  },
});
