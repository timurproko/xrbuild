// An in-memory preset store for the library's preset samples: mountPresetMenu reads and writes through it, so choosing,
// renaming, deleting, reordering, saving and resetting change only the sample's own list.
import type { PresetView } from '/features/shell/preset-menu.js';

export type SampleView = PresetView;
type SamplePreset = PresetView['presets'][number];

const initial = (): SamplePreset[] => [{ id: 'default', name: 'Default' }, { id: 'studio', name: 'Studio' }, { id: 'lab', name: 'Lab' }];

export function samplePresets(selected: string) {
  let presets = initial(), current = selected, next = 1;
  const view = (): SampleView => ({ presets, selected: current });
  return {
    view,
    load: async () => view(),
    mutate: async (operation: string, args: { id: string; index: number; name: string }) => {
      if (operation === 'reorder') { const [moved] = presets.splice(presets.findIndex(p => p.id === args.id), 1); presets.splice(args.index, 0, moved!); }
      else if (operation === 'select') current = args.id;
      else if (operation === 'rename') presets = presets.map(p => (p.id === args.id ? { ...p, name: args.name } : p));
      else if (operation === 'delete') { presets = presets.filter(p => p.id !== args.id); if (current === args.id) current = 'default'; }
      else if (operation === 'save' && args.id) current = args.id;
      else { current = `example-${next++}`; presets = [...presets, { id: current, name: args.name }]; }
      return view();
    },
    reset: async () => { presets = initial(); current = selected; },
  };
}

// The tile's frame is sandboxed without allow-forms, so the browser drops a native form submission before the submit
// event, and the Save preset dialog's own handler would never run. Pressing Save sends that event directly; the form's
// handler cancels it, so nothing is submitted and the sample list is the only thing that changes.
export function reachSaveHandler() {
  document.addEventListener('click', event => {
    const save = (event.target as Element).closest<HTMLButtonElement>('[data-preset-save-ok]');
    if (!save || save.disabled) return;
    event.preventDefault();
    save.form!.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter: save }));
  }, true);
}
