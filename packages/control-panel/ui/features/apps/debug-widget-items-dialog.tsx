import { useState } from 'react';
import { drawInto } from '../../design-system/components/draw.tsx';
import { Checkbox } from '../../design-system/components/index.ts';
import { Dialog } from '../../design-system/composites/index.ts';

export interface WidgetItem { key: string; label: string }
export interface WidgetItemsOptions {
  /** The widget's name, as its Widgets row shows it. */
  title: string;
  items: WidgetItem[];
  /** The keys of the items the widget's cards leave out now. */
  hidden: string[];
  /** Every tick or untick, with the keys now left out; the Debug board saves them with its other edits. */
  onChange(hidden: string[]): void;
}

function WidgetItems({ title, items, hidden: initial, onChange }: WidgetItemsOptions) {
  const [hidden, setHidden] = useState(() => new Set(initial));
  const toggle = (key: string, shown: boolean) => {
    const next = new Set(hidden);
    if (shown) next.delete(key); else next.add(key);
    setHidden(next);
    onChange(items.map(item => item.key).filter(item => next.has(item)));
  };
  return <Dialog title={title} titleId="debug-widget-items-title" close={{}}>
    <p className="ds-help">Choose what this widget shows. Saving the template keeps the choice.</p>
    <div className="ds-toggle-grid debug-widget-items" role="group" aria-labelledby="debug-widget-items-title">
      {items.map(item => <Checkbox key={item.key} label={item.label} checked={!hidden.has(item.key)} onChange={event => toggle(item.key, event.currentTarget.checked)} />)}
    </div>
  </Dialog>;
}

/** Opens the modal where a Debug widget's items are ticked to show or unticked to leave out; it is removed when closed. */
export function openWidgetItemsDialog(options: WidgetItemsOptions) {
  const dialog = document.createElement('dialog');
  dialog.className = 'ds-dialog ds-dialog-small debug-widget-items-dialog';
  dialog.setAttribute('aria-labelledby', 'debug-widget-items-title');
  const dispose = drawInto(dialog, <WidgetItems {...options} />);
  document.body.append(dialog);
  dialog.querySelector('.ds-dialog-close')?.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { dispose(); dialog.remove(); }, { once: true });
  dialog.showModal();
  return dialog;
}
