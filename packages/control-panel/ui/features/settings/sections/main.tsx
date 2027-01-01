import { useEffect, useRef, useState, type RefObject } from 'react';
import { IconButton } from '../../../design-system/components/index.ts';
import { PropertyField } from '../../../design-system/composites/index.ts';
import type { DomainFolder, SettingsActions } from '../../../state/types.ts';
import { registerSection, type SectionProps } from '../registry.ts';

const MISSING = 'Folder not created yet';
const RECHECK_MS = 5000;
// The last answer for each folder, so a redrawn tab starts from it instead of enabling the button until the check returns.
const known = new Map<string, boolean>();

/**
 * Whether the Domain field's folder exists: read when the folder changes, when the panel comes back into view or focus,
 * and every few seconds while it is missing and shown, since the built app makes it on its first start. A press that
 * finds it gone answers too. Null until the first answer.
 */
function useFolderExists(folder: DomainFolder | null, actions: SettingsActions, grid: RefObject<HTMLElement | null>) {
  const key = folder ? `${folder.domain}\n${folder.packageId}` : null;
  const [, redraw] = useState(0);
  const settle = useRef<(exists: boolean | null) => void>(() => {});
  useEffect(() => {
    if (!folder || key === null) return;
    let live = true, timer = 0;
    const answer = (exists: boolean | null) => {
      if (!live) return;
      if (exists !== null && exists !== known.get(key)) { known.set(key, exists); redraw(n => n + 1); }
      clearTimeout(timer);
      if (known.get(key) === false) timer = window.setTimeout(read, RECHECK_MS);
    };
    function read() {
      if (document.hidden || grid.current?.checkVisibility() === false) { answer(null); return; }
      void actions.checkDomainFolder(folder!).then(answer);
    }
    const again = () => { if (!document.hidden) read(); };
    settle.current = answer;
    read();
    window.addEventListener('focus', again);
    document.addEventListener('visibilitychange', again);
    return () => { live = false; clearTimeout(timer); window.removeEventListener('focus', again); document.removeEventListener('visibilitychange', again); };
  }, [key]);
  return { exists: key === null ? null : known.get(key) ?? null, settle };
}

/**
 * Domain, the one Desktop value that names where a built package keeps its data; a preset saves it with the rest. The tab
 * reads Other, but its key stays `main`, the name saved tab orders, Run values and presets already hold. Its folder button
 * stays focusable while the folder is missing, so its reason reaches the keyboard and screen readers as well as the mouse,
 * and its id lets a redraw of the card give keyboard focus back to it.
 */
function Other({ model }: SectionProps) {
  const { folder, ...domain } = model.main!;
  const grid = useRef<HTMLDivElement>(null);
  const { exists, settle } = useFolderExists(folder, model.actions, grid);
  const missing = exists === false;
  const press = () => { const answer = settle.current; void model.actions.openDomainFolder(folder!).then(answer); };
  const open = folder
    ? <IconButton id="domain-open-folder" size="sm" icon="folder" label="Open folder" tooltip={missing ? MISSING : 'Open folder'} aria-disabled={missing || undefined}
      aria-description={missing ? MISSING : undefined} onClick={missing ? undefined : press} />
    : undefined;
  return <div className="settings-grid" ref={grid}><PropertyField property={{ ...domain, trailingAction: open }} /></div>;
}

registerSection({ key: 'main', title: 'Other', when: (features, model) => features.includes('main') && !!model.main, Component: Other });
