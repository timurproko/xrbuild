// What the Hands fullscreen button's right-click menu shows: the displays to open on and, under a line, the keep-panel choices.
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { ContextMenu, MenuItem } from '../../design-system/composites/index.ts';

export interface ScreenMenuView {
  at: { x: number; y: number } | null;
  host: HTMLElement;
  /** A single disabled row saying why no display can be chosen. */
  message?: string;
  choices?: Array<{ key: string; name: string; size: string; checked: boolean }>;
  keepPanel?: { label: string; checked: boolean };
  autoFullscreen?: { label: string; checked: boolean };
  onChoose: (key: string) => void;
  onKeepPanel: () => void;
  onAutoFullscreen: () => void;
  onClose: (reason: { escape: boolean }) => void;
}

function Label({ name, size }: { name: string; size?: string }) {
  return <span className="ds-screen-text"><span className="ds-screen-name">{name}</span>{size ? <span className="ds-screen-size">{size}</span> : null}</span>;
}

/** The menu's rows; the Design library draws these same rows inside a menu that is already open. */
export function ScreenRows(view: Omit<ScreenMenuView, 'at' | 'host' | 'onClose'>) {
  return (
    <>
      {view.message ? <MenuItem disabled>{view.message}</MenuItem> : <>
        {view.choices!.map(choice => <MenuItem key={choice.key} checked={choice.checked} data-screen-key={choice.key} onClick={() => view.onChoose(choice.key)}><Label name={choice.name} size={choice.size} /></MenuItem>)}
        {view.keepPanel ? <>
          <hr />
          <button type="button" role="menuitemcheckbox" aria-checked={view.keepPanel.checked} data-keep-panel="" onClick={view.onKeepPanel}><Label name={view.keepPanel.label} /></button>
        </> : null}
        {view.autoFullscreen ? <button type="button" role="menuitemcheckbox" aria-checked={view.autoFullscreen.checked} data-auto-fullscreen="" onClick={view.onAutoFullscreen}><Label name={view.autoFullscreen.label} /></button> : null}
      </>}
    </>
  );
}

function View(view: ScreenMenuView) {
  return <ContextMenu label="Fullscreen display" className="ds-fullscreen-screens" at={view.at} host={view.host} onClose={view.onClose}><ScreenRows {...view} /></ContextMenu>;
}

/** A menu drawn from a root of its own (the menu itself is attached to `view.host`); each call draws the newest view, and `dispose` takes it away. */
export function drawScreenMenu() {
  const root = createRoot(document.createElement('div'));
  const draw = (view: ScreenMenuView) => flushSync(() => root.render(<View {...view} />));
  draw.dispose = () => root.unmount();
  return draw;
}
