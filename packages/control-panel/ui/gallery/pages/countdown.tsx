import { Countdown } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'The time left of a timed wait, as minutes and seconds in figures of one width so the line never moves while it counts. "at most" marks a wait that can end sooner. At zero the screen names what happens next instead of 0:00, and screen readers do not hear every second.',
  usedIn: 'Debug test',
  variants: [
    { label: 'A wait that runs its full time', node: <Countdown seconds={42} /> },
    { label: 'A wait that can end sooner', node: <Countdown seconds={20} upTo /> },
    { label: 'Ten minutes', node: <Countdown seconds={600} /> },
    { label: 'Last second', node: <Countdown seconds={1} /> },
  ],
  usage: {
    import: "import { Countdown, useCountdown } from '/design-system/components/index.ts';",
    code: 'const left = useCountdown(wait?.until, clockOffset);\nleft ? <Countdown seconds={left} upTo={wait.upTo} /> : wait.then\n// A wait with no known limit shows no countdown',
    live: <Countdown seconds={42} upTo />,
  },
});
