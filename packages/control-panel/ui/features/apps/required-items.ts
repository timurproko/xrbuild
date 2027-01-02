// What each app's libraries require before it runs, as the panel last said (GET required-items), for Play and the App
// card. It is read when an app's App card opens, when a library that declares items saves a setting, when a job of the
// app starts or ends, and when a run is refused for them.
import { useEffect, useSyncExternalStore } from 'react';
import { projectUrl } from './app-icon.ts';
import type { RequiredItem } from '../../shared/models/required-items.ts';

const known = new Map<string, RequiredItem[]>();
const reading = new Map<string, Promise<void>>();
const readAgain = new Set<string>();
const listeners = new Set<() => void>();
const jobStates = new Map<number, string>();

export function subscribeRequiredItems(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** The app's required items as last read, or null before the first answer; the first ask reads them. */
export function requiredItemsOf(projectId: string | null | undefined): RequiredItem[] | null {
  if (!projectId) return null;
  if (!known.has(projectId) && !reading.has(projectId)) void refreshRequiredItems(projectId);
  return known.get(projectId) ?? null;
}

/** Reads the app's required items again; a read asked for while one runs follows it. A failed read keeps what was known. */
export function refreshRequiredItems(projectId: string): Promise<void> {
  const current = reading.get(projectId);
  if (current) { readAgain.add(projectId); return current; }
  const read = fetch(`${projectUrl(projectId)}/required-items`, { cache: 'no-store' })
    .then(response => response.ok ? response.json() as Promise<{ items: RequiredItem[] }> : null)
    .then(answer => {
      if (!answer || JSON.stringify(answer.items) === JSON.stringify(known.get(projectId))) return;
      known.set(projectId, answer.items);
      for (const listener of [...listeners]) listener();
    })
    .catch(() => { /* the run's own refusal still guards it */ })
    .finally(() => {
      reading.delete(projectId);
      if (readAgain.delete(projectId)) void refreshRequiredItems(projectId);
    });
  reading.set(projectId, read);
  return read;
}

/** A job of an app read before may change what it requires (a download starts or ends): read it again when its state changes. */
export function requiredItemsJobChanged(job: { id: number; state: string; projectId?: string | null }): void {
  if (!job.projectId || !known.has(job.projectId) || jobStates.get(job.id) === job.state) return;
  jobStates.set(job.id, job.state);
  void refreshRequiredItems(job.projectId);
}

/** Reads again every app's items read before (a refused run: the page's list was behind the panel's). */
export const refreshKnownRequiredItems = () => Promise.all([...known.keys()].map(refreshRequiredItems));

if (typeof document !== 'undefined') document.addEventListener('component-settings-saved', event => {
  const id = (event as CustomEvent<{ id: string }>).detail?.id;
  if (id) void refreshRequiredItems(id);
});

/** The app's required items for a view, read again whenever the view opens for it. */
export function useRequiredItems(projectId: string | null | undefined): RequiredItem[] | null {
  const items = useSyncExternalStore(subscribeRequiredItems, () => projectId ? known.get(projectId) ?? null : null, () => null);
  useEffect(() => { if (projectId) void refreshRequiredItems(projectId); }, [projectId]);
  return items;
}

/**
 * Brings up the small tab that shows the item, with its section, and scrolls it into view: the App card's tabs are found by
 * their element ids (see app.tsx), so nothing happens while the card is not drawn.
 */
export function revealRequiredItem(item: Pick<RequiredItem, 'library' | 'subtab'>): void {
  const key = `library-${item.library.replace(/[^\w-]/g, '-')}-${item.subtab}`;
  const panel = document.getElementById(`app-subpanel-${key}`);
  if (!panel) return;
  const section = panel.closest<HTMLElement>('[data-app-section]');
  if (section?.hidden) document.getElementById(`app-tab-${section.dataset.appSection}`)?.click();
  document.getElementById(`app-subtab-${key}`)?.click();
  requestAnimationFrame(() => panel.scrollIntoView({ block: 'center', behavior: 'smooth' }));
}
