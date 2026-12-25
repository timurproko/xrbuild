import type { ReactNode } from 'react';
import { DialogClose } from './dialog.tsx';
import { iconSvg } from '../design-system.js';
import { IconButton, join } from '../components/index.ts';

export interface PresetEntry { id: string; name: string; draggable: boolean }

export interface PresetMenuProps {
  /** Prefix of the per-page class names the menu carries beside its own (`xrb`, `hands`, `debug`). */
  classPrefix: string;
  /** The button's name and the menu's label. The button's state attributes after the first draw belong to the page script (see the note below). */
  name: string;
  menu: ReactNode;
  context: ReactNode;
}

/**
 * The Presets button with its two floating menus. The page script opens, closes and places the menus and keeps the
 * button's state attributes (label, tooltip, expanded, disabled, the custom dot) as the values change, so this component
 * is given the same constant props on every draw: React then writes nothing over what the script set.
 */
export function PresetMenu({ classPrefix, name, menu, context }: PresetMenuProps) {
  return <>
    <IconButton icon="presets" label={name} tooltip={name} data-presets-button="" aria-haspopup="menu" aria-expanded="false" />
    <div className={`menu xrb-preset-menu ${classPrefix}-presets-menu`} role="menu" aria-label={name} hidden>{menu}</div>
    <div className={`menu xrb-preset-context ${classPrefix}-presets-context`} role="menu" aria-label="Preset actions" hidden>{context}</div>
  </>;
}

const Check = ({ shown, classPrefix }: { shown: boolean; classPrefix: string }) => <span className={`xrb-preset-check ${classPrefix}-preset-check`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: shown ? iconSvg('check') : '' }} />;

const EditRow = ({ classPrefix, height, children }: { classPrefix: string; height: number; children: ReactNode }) => <div className={`xrb-preset-edit ${classPrefix}-preset-edit`} style={{ height }}>{children}</div>;

export interface PresetListProps {
  presets: PresetEntry[];
  selected: string;
  /** No preset matches the values in use: a Custom row heads the list. */
  custom: boolean;
  classPrefix: string;
  /** Save preset… and Reset to defaults close the list; a menu that only chooses and manages presets leaves them out. */
  withActions: boolean;
  /** Draws this node in place of the preset's row (its inline rename field), or before the first separator when no row has the id. */
  editing?: { id: string; replacesRow: boolean; height: number; node: ReactNode } | null;
}

/** The rows of an open preset menu. A row is a draggable checkbox item: a grip, the name and a check for the one in use. */
export function PresetList({ presets, selected, custom, classPrefix, withActions, editing }: PresetListProps) {
  const rows = presets.map(preset => editing?.replacesRow && editing.id === preset.id ? <EditRow key={`edit-${preset.id}`} classPrefix={classPrefix} height={editing.height}>{editing.node}</EditRow> : (
    <button key={preset.id} type="button" role="menuitemcheckbox" aria-checked={preset.id === selected} draggable={preset.draggable} data-preset-id={preset.id} data-preset-name={preset.name}>
      <span className="xrb-preset-grip" aria-hidden="true" dangerouslySetInnerHTML={{ __html: iconSvg('grip') }} />
      <span className="xrb-preset-label">{preset.name}</span>
      <Check classPrefix={classPrefix} shown={preset.id === selected} />
    </button>
  ));
  const insertAt = editing && !editing.replacesRow ? rows.length : -1;
  return <>
    {custom ? <>
      <button type="button" className={join('xrb-preset-custom', `${classPrefix}-preset-custom`)} role="menuitemcheckbox" aria-checked="true" data-preset-custom="" data-preset-name="Custom">
        <span className="xrb-preset-label">Custom</span><Check classPrefix={classPrefix} shown />
      </button>
      <hr role="separator" />
    </> : null}
    {rows}
    {withActions ? <>
      {insertAt >= 0 ? <EditRow classPrefix={classPrefix} height={editing!.height}>{editing!.node}</EditRow> : null}
      {presets.length ? <hr role="separator" /> : null}
      <button type="button" role="menuitem" data-preset-store="">Save preset…</button>
      <hr role="separator" />
      <button type="button" role="menuitem" data-preset-reset="">Reset to defaults</button>
    </> : (insertAt >= 0 ? <EditRow classPrefix={classPrefix} height={editing!.height}>{editing!.node}</EditRow> : null)}
  </>;
}

/** What the open menu says in place of the rows while presets load or could not be read. */
export function PresetNotice({ kind }: { kind: 'loading' | 'error' }) {
  return kind === 'loading'
    ? <div role="status">Loading presets…</div>
    : <><div role="status">Could not load presets.</div><button type="button" role="menuitem" data-preset-retry="">Retry</button></>;
}

/** The actions of a right-clicked preset row. A locked preset (a shipped or read-only one) can only be duplicated. */
export function PresetActions({ locked, confirmText }: { locked: boolean; confirmText?: string }) {
  return <>
    <button type="button" role="menuitem" data-preset-action="rename" hidden={locked}>Rename</button>
    <button type="button" role="menuitem" data-preset-action="duplicate">Duplicate</button>
    <button type="button" role="menuitem" className={confirmText ? 'danger-item' : undefined} data-preset-action="delete" data-confirmed={confirmText ? '' : undefined} hidden={locked}>{confirmText ?? 'Delete'}</button>
  </>;
}

export interface PresetSaveProps {
  title: string;
  targets: Array<{ id: string; name: string }>;
  /** The preset the Save-to list starts on; none starts on New preset…. */
  start: string | null;
  maxName: number;
}

/** The Save preset form: choose a preset to overwrite or name a new one. The page script wires its fields and buttons. */
export function PresetSave({ title, targets, start, maxName }: PresetSaveProps) {
  return (
    <form method="dialog" className="xrb-stack">
      <div className="xrb-dialog-header"><h3>{title}</h3><DialogClose attributes={{ 'data-preset-save-close': '' }} /></div>
      <label><span>Save to</span>
        <select data-preset-save-target="" defaultValue={start ?? ''}>
          <option value="">New preset…</option>
          {targets.map(preset => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
        </select>
      </label>
      <label data-preset-save-name-field=""><span>Name</span><input data-preset-save-name="" maxLength={maxName} autoComplete="off" defaultValue="" /><span className="xrb-help field-error" data-preset-save-error="" hidden /></label>
      <div className="xrb-dialog-actions">
        <button type="button" className="action-button" data-preset-save-cancel="" data-away-safe="">Cancel</button>
        <button type="submit" className="action-button primary" data-preset-save-ok="">Save</button>
      </div>
    </form>
  );
}
