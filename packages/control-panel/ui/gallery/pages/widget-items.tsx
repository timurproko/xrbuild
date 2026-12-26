import { Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

// The tile opens the Debug board's widget items dialog with openWidgetItemsDialog and a sample widget.
const frame = (state: string, height = 220) => ({ src: `/gallery/fixtures/dialogs.html?state=${state}`, height });

export default definePage({
  description: "Chooses which items a Debug widget's cards show.",
  usedIn: "Debug widgets",
  variants: [
    { label: 'Items', frame: frame('widget-items') },
  ],
  usage: {
    import: "import { openWidgetItemsDialog } from '/features/apps/debug-widget-items-dialog.tsx';",
    code: 'openWidgetItemsDialog({ title, items, hidden, onChange });',
    live: <Text variant="help" as="p">The tile opens the dialog with a sample widget; nothing is saved.</Text>,
  },
});
