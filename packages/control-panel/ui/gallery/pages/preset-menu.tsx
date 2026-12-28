// The Run presets menu: features/shell/preset-menu.js keeps its state and draws it with the PresetMenu components, so each
// tile mounts that script and shows what it drew.
import { useEffect, useRef } from 'react';
import { mountPresetMenu } from '/features/shell/preset-menu.js';
import { Flex, Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';
import { samplePresets } from '../fixtures/sample-presets.ts';

const frame = (state: string, height = 260) => ({ src: `/gallery/fixtures/context-menu.html?state=${state}`, height });

function Presets({ selected, readOnly = false, hint }: { selected: string; readOnly?: boolean; hint?: string }) {
  const slot = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const sample = samplePresets(selected);
    let menu: ReturnType<typeof mountPresetMenu> | undefined, gone = false;
    // The script draws with flushSync, which React refuses inside its own effect, so it mounts right after the commit.
    queueMicrotask(() => {
      if (gone) return;
      menu = mountPresetMenu(slot.current!, { protectedId: 'default', readOnlyIds: new Set(readOnly ? sample.view().presets.map(p => p.id) : []), ...sample });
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
    { label: 'Read only', plain: true, node: <Presets selected="studio" readOnly hint="Names and values are read-only; order can change." /> },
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
