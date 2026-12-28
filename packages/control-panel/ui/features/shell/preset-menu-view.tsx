// What preset-menu.js shows, drawn with the design-system preset components. The controller keeps the state and the
// behaviour; this file turns a snapshot of that state into elements, so every redraw is one call.
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { NameEditor, PresetActions, PresetList, PresetMenu, PresetNotice, PresetSave, type NameEditorType, type PresetSaveProps } from '../../design-system/composites/index.ts';
import { drawInto } from '../../design-system/components/draw.tsx';
export { bindPresetReorder } from '../../design-system/composites/preset-menu.tsx';

export interface PresetEditing {
  id: string;
  /** The row being renamed exists in the list: the field takes its place. */
  replacesRow: boolean;
  value: string;
  maxName: number;
  height: number;
  type: NameEditorType;
  anchorLeft: number;
  onFinish: (save: boolean, name: string) => void;
}

export interface PresetMenuView {
  classPrefix: string;
  name: string;
  /** Rows, a loading or failure notice, or nothing yet. */
  content: 'rows' | 'loading' | 'error' | 'none';
  presets: Array<{ id: string; name: string }>;
  selected: string;
  custom: boolean;
  withActions: boolean;
  editing: PresetEditing | null;
  context: { locked: boolean; confirmText?: string } | null;
}

function View(view: PresetMenuView) {
  const { classPrefix, editing } = view;
  const menu = view.content === 'rows'
    ? <PresetList presets={view.presets} selected={view.selected} custom={view.custom} classPrefix={classPrefix} withActions={view.withActions}
        editing={editing ? { id: editing.id, replacesRow: editing.replacesRow, height: editing.height, node:
          <NameEditor key={editing.id} value={editing.value} label="Preset name" maxLength={editing.maxName} type={editing.type} anchorLeft={editing.anchorLeft} alignText={false}
            rowStyle={{ height: `${editing.height - 8 > 24 ? editing.height - 8 : 24}px` }} attributes={{ input: { 'data-preset-input': '' }, apply: { 'data-preset-apply': '' }, cancel: { 'data-preset-cancel': '' } }} onFinish={editing.onFinish} /> } : null} />
    : view.content === 'none' ? null : <PresetNotice kind={view.content} />;
  return <PresetMenu classPrefix={classPrefix} name={view.name} menu={menu} context={view.context ? <PresetActions locked={view.context.locked} confirmText={view.context.confirmText} /> : null} />;
}

/** Draws the Presets button and its menus in `slot`; the returned function draws the newest snapshot, and `dispose` takes the view away. */
export function drawPresetMenu(slot: HTMLElement) {
  const root = createRoot(slot);
  const draw = (view: PresetMenuView) => flushSync(() => root.render(<View {...view} />));
  draw.dispose = () => { root.unmount(); slot.replaceChildren(); };
  return draw;
}

/** The Save preset form inside `dialog`; returns what takes it away. */
export function drawPresetSave(dialog: HTMLElement, props: PresetSaveProps) {
  return drawInto(dialog, <PresetSave {...props} />);
}
