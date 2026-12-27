import { Grid } from '/design-system/components/index.ts';
import { EmptyState } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'The quiet note a list shows when it has nothing to list.',
  usedIn: 'Sidebars, Jobs, Layers',
  variants: [
    { label: 'Default', node: <EmptyState>Nothing here yet.</EmptyState> },
    { label: 'Build reference and App AI', wide:true, node: <Grid>
      <div className="ds-stack" data-empty-reference="build"><h3>Build (previous)</h3><EmptyState as="p" data-locked-by-rebuild="">Locked until rebuild.</EmptyState></div>
      <div className="ds-stack" data-empty-reference="ai"><h3>App AI (off)</h3><EmptyState as="p">Enable AI to use models in this app.</EmptyState></div>
    </Grid> },
    { label: 'Error', node: <EmptyState as="p" error>Could not load the list.</EmptyState> },
  ],
  usage: {
    import: "import { EmptyState } from '/design-system/composites/index.ts';",
    code: '<EmptyState>Nothing here yet.</EmptyState>',
    live: <EmptyState>No items.</EmptyState>,
  },
});
