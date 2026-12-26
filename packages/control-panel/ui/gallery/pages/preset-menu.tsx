// The Run presets menu: features/shell/preset-menu.js keeps its state and draws it with the PresetMenu components, so each
// tile mounts that script and shows what it drew.
import { useEffect, useRef } from 'react';
import { mountPresetMenu } from '/features/shell/preset-menu.js';
import { Flex, Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

type Preset = { id: string; name: string };
const initial = (): Preset[] => [{ id: 'default', name: 'Default' }, { id: 'studio', name: 'Studio' }, { id: 'lab', name: 'Lab' }];

const frame = (state: string, height = 260) => ({ src: `/gallery/fixtures/context-menu.html?state=${state}`, height });
const rows = [{ id: 'default', name: 'Default', draggable: false }, { id: 'studio', name: 'Studio', draggable: true }, { id: 'lab', name: 'Lab', draggable: true }];

function Presets({ selected, readOnly = false, hint }: { selected: string; readOnly?: boolean; hint?: string }) {
  const slot = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let presets = initial(), current = selected, next = 1;
    const view = () => ({ presets, selected: current });
    let menu: ReturnType<typeof mountPresetMenu> | undefined, gone = false;
    // The script draws with flushSync, which React refuses inside its own effect, so it mounts right after the commit.
    queueMicrotask(() => { if (!gone) menu = mount(); });
    const mount = () => mountPresetMenu(slot.current!, {
      protectedId: 'default', readOnlyIds: new Set(readOnly ? presets.map(p => p.id) : []), load: async () => view(),
      mutate: async (operation: string, args: { id: string; index: number; name: string }) => {
        if (operation === 'reorder') { const [moved] = presets.splice(presets.findIndex(p => p.id === args.id), 1); presets.splice(args.index, 0, moved!); }
        else if (operation === 'select') current = args.id;
        else if (operation === 'rename') presets = presets.map(p => (p.id === args.id ? { ...p, name: args.name } : p));
        else if (operation === 'delete') { presets = presets.filter(p => p.id !== args.id); if (current === args.id) current = 'default'; }
        else { current = `example-${next++}`; presets = [...presets, { id: current, name: args.name }]; }
        return view();
      },
      reset: async () => { presets = initial(); current = selected; },
    });
    return () => { gone = true; menu?.dispose(); };
  }, [selected, readOnly]);
  return <>
    <Flex as="span"><Text variant="help">Presets</Text><span ref={slot} data-react-island="" /></Flex>
    {hint ? <Text variant="help" as="p">{hint}</Text> : null}
  </>;
}

export default definePage({
  description: 'The Presets button: choose, save, rename and reorder a saved set of values.',
  usedIn: 'Run presets, Hands, Debug, Controllers',
  variants: [
    { label: 'Default', plain: true, node: <Presets selected="default" /> },
    { label: 'Custom', plain: true, node: <Presets selected="custom" hint="The dot shows values that match no preset." /> },
    { label: 'Read only', plain: true, node: <Presets selected="studio" readOnly hint="Every preset is locked." /> },
    { label: 'Open', frame: frame('presets-open') },
    { label: 'Open, custom values', frame: frame('presets-custom') },
    { label: 'Loading', frame: frame('presets-loading', 140) },
    { label: 'Could not load', frame: frame('presets-error', 140) },
  ],
  usage: {
    import: "import { mountPresetMenu } from '/features/shell/preset-menu.js';\nimport { PresetActions, PresetList, PresetMenu, PresetNotice, PresetSave } from '/design-system/composites/index.ts';",
    code: "// mountPresetMenu draws <PresetMenu> with <PresetList> or <PresetNotice> for its rows, <PresetActions> for a right-clicked row\n// and <PresetSave> in its Save preset dialog\nmountPresetMenu(slot, { load, mutate, reset, protectedId: 'default', label: 'Run presets' });",
    live: <Presets selected="default" />,
  },
});
