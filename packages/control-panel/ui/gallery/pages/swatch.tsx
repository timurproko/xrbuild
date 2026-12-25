import { Swatch } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const colours = ['#3366ff', '#33aa66', '#e0a030', '#d94c4c', '#8a5cf5', '#26a69a'];

export default definePage({
  description: 'A round colour choice.',
  usedIn: 'Hands display, page menus',
  variants: [
    { label: 'Colours', node: <div className="row">{colours.map(colour => <Swatch key={colour} label={`Colour ${colour}`} color={colour} />)}</div> },
    { label: 'Selected', node: <div className="row">{colours.map((colour, index) => <Swatch key={colour} label={`Selected colour ${colour}`} color={colour} aria-pressed={index === 0} />)}</div> },
    { label: 'None', node: <div className="row"><Swatch label="No colour" data-swatch="none" /></div> },
  ],
  usage: {
    import: "import { Swatch } from '/design-system/components/index.ts';",
    code: '<Swatch label="Choose grid color" color="#3366ff" onClick={open} />',
    live: <Swatch label="Choose grid colour" color="#3366ff" />,
  },
});
