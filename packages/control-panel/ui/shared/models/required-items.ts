// What an app needs before it runs, as its libraries declare it (`componentLibrary.required`) and the panel finds it
// (GET required-items): Play, the App card's dots and the page's answer to a refused run all read this one list. Pure.
import type { SubtabDot } from './app-subtabs.ts';

export type RequiredItemState = 'needed' | 'in-progress' | 'ready' | 'failed';
export interface RequiredItem {
  id: string;
  label: string;
  library: string;
  subtab: string;
  subtabLabel: string;
  state: RequiredItemState;
  detail?: string;
}

/** The refusal's `details.reason` when a run waits for required items. */
export const REQUIRED_ITEMS_REFUSAL = 'required-items';

/** The App card's section that shows a library's settings: App for the app's own library, else the library's name. */
export interface RequiredItemsProject { key?: string; componentGroups?: readonly { id: string; label: string }[] }
const sectionOf = (p: RequiredItemsProject, library: string) => library === p.key ? 'App' : p.componentGroups?.find(group => group.id === library)?.label ?? 'App';

const waiting = (items: readonly RequiredItem[] | null | undefined) => (items ?? []).filter(item => item.state !== 'ready');

/** Play's reason to stay off: what is not ready and where it is got ready; null when nothing waits, or nothing is known yet. */
export function requiredBlocker(items: readonly RequiredItem[] | null | undefined, p: RequiredItemsProject): string | null {
  const open = waiting(items);
  if (!open.length) return null;
  const where = [...new Set(open.map(item => `${sectionOf(p, item.library)} > ${item.subtabLabel}`))].join(' and ');
  return `${open.map(item => item.label).join(' and ')} not ready: see ${where}`;
}

/** A library's small tab's dot while an item it shows is not ready, naming the first. */
export function requiredSubtabDot(items: readonly RequiredItem[] | null | undefined, library: string, subtab: string): SubtabDot | null {
  const item = waiting(items).find(candidate => candidate.library === library && candidate.subtab === subtab);
  return item ? { dot: 'warning', dotLabel: `${item.label} not ready` } : null;
}

/** The dot of the section that holds a library's small tabs while one of its items is not ready, naming its small tab. */
export function requiredSectionDot(items: readonly RequiredItem[] | null | undefined, library: string): SubtabDot | null {
  const item = waiting(items).find(candidate => candidate.library === library);
  return item ? { dot: 'warning', dotLabel: `${item.subtabLabel}: ${item.label} not ready` } : null;
}
