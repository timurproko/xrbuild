import type { ComponentGroup, ComponentHeading } from '@app/runtime/core';
import { HttpError } from './http.ts';
import { REQUIRED_ITEMS_REFUSAL, type RequiredItem, type RequiredItemState } from '../ui/shared/models/required-items.ts';

export type { RequiredItem, RequiredItemState };

/** How XR Build finds one kind of required item for an app: the declaring library's group carries the app's values. */
export type RequiredItemCheck = (projectId: string, group: ComponentGroup) => Promise<{ state: RequiredItemState; detail?: string }>;

/** Every item the app's libraries require, each with its state. One XR Build has no check for cannot be got ready here. */
export async function requiredItems(projectId: string, groups: readonly ComponentGroup[], checks: ReadonlyMap<string, RequiredItemCheck>): Promise<RequiredItem[]> {
  const items = groups.flatMap(group => (group.required ?? []).map(item => ({ group, item })));
  return Promise.all(items.map(async ({ group, item }) => {
    const check = checks.get(item.id);
    const found = check ? await check(projectId, group) : { state: 'failed' as const, detail: 'This version of XR Build cannot get it ready' };
    const heading = group.parameters[item.subtab] as ComponentHeading | undefined;
    return { id: item.id, label: item.label, library: group.id, subtab: item.subtab, subtabLabel: heading?.label ?? item.subtab,
      state: found.state, ...(found.state === 'failed' && found.detail ? { detail: found.detail } : {}) };
  }));
}

/** A run of an app whose required items are not all ready is refused with a 409 that names them and their small tab. */
export function refuseRequiredItems(appName: string, items: readonly RequiredItem[]): void {
  const waiting = items.filter(item => item.state !== 'ready');
  if (!waiting.length) return;
  const where = [...new Set(waiting.map(item => item.subtabLabel))].join(' and ');
  throw new HttpError(409, `${appName} needs ${waiting.map(item => item.label).join(' and ')} first. Get ${waiting.length > 1 ? 'them' : 'it'} ready in the App card's ${where} tab.`,
    // The page opens the items' small tab instead of showing an error.
    { reason: REQUIRED_ITEMS_REFUSAL, items: waiting });
}
