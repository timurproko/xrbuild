// Each tile draws the Toast component the page's toast() script draws. The corner layer that stacks and times the cards
// belongs to the script (enhancers/toast.js), so a tile shows the card on its own.
import { Toast, type ToastProps } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

const card = (props: ToastProps) => <div style={{ width: '100%', maxWidth: 360 }}><Toast {...props} /></div>;

export default definePage({
  description: 'A short notice in the corner that fades away or waits for a choice.',
  usedIn: '25 scripts on every page',
  variants: [
    { label: 'Info', node: card({ title: 'Saved', message: 'Your changes are kept.', tone: 'info' }) },
    { label: 'Success', node: card({ title: 'Built', message: 'The package is ready.', tone: 'ok' }) },
    { label: 'Warning', node: card({ title: 'Almost full', message: 'Less than 1 GB is left.', tone: 'warn' }) },
    { label: 'Error', node: card({ title: 'Build failed', message: 'Exit code 1.', tone: 'err' }) },
    { label: 'With a secondary action', node: card({ title: 'Update ready', message: 'Restart to finish.', tone: 'rebuild', action: { label: 'Restart' } }) },
    { label: 'Wrapping title', node: card({ title: 'The panel could not complete its previous restart', message: 'Restart to try again.', tone: 'err', action: { label: 'Restart' } }) },
  ],
  usage: {
    import: "import { toast } from '/design-system/enhancers/toast.js';\nimport { Toast } from '/design-system/composites/index.ts';",
    code: "// toast() draws each notice with <Toast />\ntoast({ title: 'Saved', message: 'Your changes are kept.', tone: 'ok' });",
    live: card({ title: 'Saved', message: 'Your changes are kept.', tone: 'ok' }),
  },
});
