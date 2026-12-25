import { Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

// The tile draws the Apps page's icon studio with mountIconStudioDialog and opens it as Upload image opens it.
const frame = (state: string, height = 680) => ({ src: `/gallery/fixtures/dialogs.html?state=${state}`, height });

export default definePage({
  description: "Renders a 3D icon or takes a chosen PNG as a project's icon.",
  usedIn: "Apps (Change icon)",
  variants: [
    { label: 'Upload', wide: true, frame: frame('icon-studio') },
  ],
  usage: {
    import: "import { mountIconStudioDialog } from '/features/apps/icon-studio-dialog.tsx';",
    code: "mountIconStudioDialog(document.querySelector('#studio'));",
    live: <Text variant="help" as="p">The tile shows the dialog without a project; nothing is uploaded.</Text>,
  },
});
