import { Recovery } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'What a failed save offers: try again, or go back to the saved values.',
  usedIn: 'Hands (three places)',
  variants: [
    { label: 'Retry', node: <Recovery message="Could not save the layer." onRetry={() => {}} /> },
    { label: 'Use saved', node: <Recovery message="The saved values changed." discard onRetry={() => {}} onDiscard={() => {}} /> },
  ],
  usage: {
    import: "import { Recovery } from '/design-system/composites/index.ts';",
    code: '<Recovery message={problem} discard={conflict} onRetry={save} onDiscard={useSaved} />',
    live: <Recovery message="Could not save." onRetry={() => {}} />,
  },
});
