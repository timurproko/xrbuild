import { useRef, useState } from 'react';
import { Button } from '/design-system/components/index.ts';
import { setRevealed } from '/design-system/design-system.js';
import { definePage } from '../library.ts';
import { TokenTable } from '../token-table.tsx';

function Reveal() {
  const content = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const toggle = () => { setRevealed(content.current!, !open); setOpen(!open); };
  return (
    <div className="xrb-stack">
      <Button onClick={toggle} aria-expanded={open}>Toggle reveal</Button>
      <div ref={content} className="xrb-empty-state" hidden>Animated reveal content.</div>
    </div>
  );
}

function Preference() {
  const [reduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  return <p className="xrb-help">Reduced motion is {reduced ? 'on' : 'off'} for this browser. When it is on, reveals, tab underlines and card heights change at once.</p>;
}

export default definePage({
  description: 'How long changes take, how they ease, and what a page does when the system asks for less motion.',
  usedIn: 'Tabs, cards, reveals',
  variants: [
    { label: 'Durations', wide: true, node: <TokenTable match={/^--xrb-duration-/} /> },
    { label: 'Easing', wide: true, node: <TokenTable match={/^--xrb-ease-/} /> },
    { label: 'Reveal', node: <Reveal /> },
    { label: 'Reduced motion', node: <Preference /> },
  ],
  usage: {
    import: "import { setRevealed } from '/design-system/design-system.js';",
    code: 'setRevealed(element, true);',
    live: <p className="xrb-help">Shows or hides an element with the shared reveal.</p>,
  },
});
