import { StepDots } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'One round dot per part of a step, all the same size: the parts done in a quieter grey, the current part in the interactive colour and the parts to come. Screen readers hear "Part 2 of 4".',
  usedIn: 'Debug test',
  variants: [
    { label: 'Before the first part', node: <StepDots count={4} current={-1} /> },
    { label: 'First part', node: <StepDots count={4} current={0} /> },
    { label: 'Part 2 of 4', node: <StepDots count={4} current={1} /> },
    { label: 'Last part', node: <StepDots count={4} current={3} /> },
    { label: 'Many parts', node: <StepDots count={21} current={8} /> },
  ],
  usage: {
    import: "import { StepDots } from '/design-system/components/index.ts';",
    code: '<StepDots count={4} current={1} />\n// A step of one part shows no dots',
    live: <StepDots count={4} current={1} />,
  },
});
