import { useState } from 'react';
import { NameEditor } from '/design-system/composites/index.ts';
import { Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const type = { fontSize: '14px', fontFamily: 'inherit', lineHeight: '20px', letterSpacing: 'normal', fontWeight: '400' };

/** The editor, then what it reported when the person finished: Apply saves, Cancel does not. */
function Demo({ label, note }: { label: string; note: (save: boolean, value: string) => string }) {
  const [done, setDone] = useState<string | null>(null);
  return done === null
    ? <NameEditor value="Studio" label={label} type={type} anchorLeft={0} alignText={false} onFinish={(save, value) => setDone(note(save, value))} />
    : <Text variant="help" as="p">{done}</Text>;
}

export default definePage({
  description: 'An inline field that renames what it replaces, with Apply and Cancel.',
  usedIn: 'Apps sidebar, presets, plugins',
  variants: [
    { label: 'Editing', node: <NameEditor value="Studio" label="App name" type={type} anchorLeft={0} alignText={false} onFinish={() => {}} /> },
    { label: 'Apply', node: <Demo label="Apply name" note={(save, value) => (save ? `Saved: ${value}` : 'Not saved')} /> },
    { label: 'Cancel', node: <Demo label="Cancel name" note={save => (save ? 'Saved' : 'Cancelled: the name stays Studio.')} /> },
  ],
  usage: {
    import: "import { NameEditor } from '/design-system/composites/index.ts';",
    code: '<NameEditor value="Studio" label="App name" type={type} anchorLeft={left} onFinish={(save, value) => save && rename(value)} />',
    live: <Text variant="help" as="p">Press Enter or Apply to save and Esc or Cancel to keep the name.</Text>,
  },
});
