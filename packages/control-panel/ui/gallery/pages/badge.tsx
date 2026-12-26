import { Badge, type Tone } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const tone = (label: string, value: Tone) => ({ label, node: <Badge tone={value}>{label}</Badge> });

export default definePage({
  description: 'A small pill that names the state of one thing.',
  usedIn: 'Plugins, Builds, Jobs, Hands, Headset Run status',
  variants: [
    tone('Neutral', 'neutral'), tone('None', 'none'), tone('Ok', 'ok'), tone('Warn', 'warn'),
    { label: 'Soft warning (standard yellow on a light tint)', node: <Badge tone="warn" variant="soft">Unavailable</Badge> },
    tone('Error', 'err'), tone('Rebuild', 'rebuild'), tone('Live', 'live'), tone('Run', 'run'),
  ],
  usage: {
    import: "import { Badge } from '/design-system/components/index.ts';",
    code: '<Badge tone="ok">Ready</Badge>',
    live: <Badge tone="ok">Ready</Badge>,
  },
});
