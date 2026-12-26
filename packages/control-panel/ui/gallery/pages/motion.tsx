import { useRef, useState } from 'react';
import { Button, Help, Stack, Text } from '/design-system/components/index.ts';
import { setRevealed } from '/design-system/design-system.js';
import { definePage } from '../library.ts';
import { TokenTable, tokenPage } from '../token-table.tsx';

function Reveal() {
  const content = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const toggle = () => { setRevealed(content.current!, !open); setOpen(!open); };
  return (
    <Stack>
      <Button onClick={toggle} aria-expanded={open}>Toggle reveal</Button>
      <Stack ref={content} hidden><Text>Animated reveal content.</Text></Stack>
    </Stack>
  );
}

function Preference() {
  const [reduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  return <Help as="p">{`Reduced motion is ${reduced ? 'on' : 'off'} for this browser. When it is on, reveals, tab underlines and card heights change at once.`}</Help>;
}

export default definePage({
  description: 'How long changes take, how they ease, and what a page does when the system asks for less motion.',
  usedIn: 'Tabs, cards, reveals',
  variants: [
    { label: 'Reveal', node: <Reveal /> },
    { label: 'Reduced motion', node: <Preference /> },
  ],
  tokens: [
    { label: 'Durations', wide: true, node: <TokenTable match={name => tokenPage(name) === 'motion' && /^--ds-duration-/.test(name)} /> },
    { label: 'Easing', wide: true, node: <TokenTable match={name => tokenPage(name) === 'motion' && !/^--ds-duration-/.test(name)} /> },
  ],
  usage: {
    import: "import { setRevealed } from '/design-system/design-system.js';",
    code: 'setRevealed(element, true);',
    live: <Reveal />,
  },
});
