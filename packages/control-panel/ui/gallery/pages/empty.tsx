import { EmptyState } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'The quiet note a list shows when it has nothing to list.',
  usedIn: 'Sidebars, Jobs, Layers',
  variants: [
    { label: 'Default', node: <EmptyState>Nothing here yet.</EmptyState> },
    { label: 'Error', node: <EmptyState as="p" error>Could not load the list.</EmptyState> },
  ],
  usage: {
    import: "import { EmptyState } from '/design-system/composites/index.ts';",
    code: '<EmptyState>Nothing here yet.</EmptyState>',
    live: <EmptyState>No items.</EmptyState>,
  },
});
