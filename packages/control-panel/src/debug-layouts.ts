// The overlay an app's selected Debug layouts make together: one ordered card list in which every card keeps its own settings.
import { createHash } from 'node:crypto';
import { MAX_DEBUG_OVERLAY_CARDS, type DebugOverlayConfig, type DebugWidget } from '@app/runtime/core';
import { HttpError } from './http.ts';

type Preset = DebugOverlayConfig['preset'];
export type DebugOverlayOptions = NonNullable<Preset['overlay']>;
export interface DebugLayout { id: string; name: string; cards: DebugWidget[]; camera?: Preset['camera'] }
export interface DebugOperationState { owner: string; libraryRevision: string; shortcutRevision: string; shortcut: string; layouts: DebugLayout[]; overlay: DebugOverlayOptions }

/** Refused as a whole: cards are never dropped to fit, and Debug is never switched off for the person. */
export function checkDebugCardCount(count: number): void {
  if (count > MAX_DEBUG_OVERLAY_CARDS) throw new HttpError(409, `Selected Debug layouts contain ${count} cards (limit ${MAX_DEBUG_OVERLAY_CARDS}). Select fewer layouts, remove cards, or turn Debug off.`, { reason: 'debug-card-limit', count, limit: MAX_DEBUG_OVERLAY_CARDS });
}
export const debugCardCount = (layouts: readonly DebugLayout[]) => layouts.reduce((count, layout) => count + layout.cards.length, 0);

const CAMERAS = 'core.cameras';
/** Unique per layout and card, and the same for the same library; a digest where the plain name would be too long. */
function instanceId(layout: string, card: string): string {
  const id = `${layout}.${card}`;
  return id.length <= 96 ? id : `w-${createHash('sha256').update(JSON.stringify([layout, card])).digest('hex')}`;
}
/**
 * One layout stays exactly as it is. Several become one list in library order, then card order: each card gets an id of its
 * own, and a camera card without its own choice takes its layout's, which the combined overlay can no longer state once.
 */
export function composeDebugLayouts(layouts: readonly DebugLayout[], overlay: DebugOverlayOptions): Preset | null {
  if (!layouts.length) return null;
  checkDebugCardCount(debugCardCount(layouts));
  if (layouts.length === 1) return { ...structuredClone(layouts[0]), overlay: { ...overlay } };
  const cards = layouts.flatMap(layout => layout.cards.map((card): DebugWidget => {
    const widget = typeof card === 'string' ? { id: card, topic: card } : structuredClone(card);
    return { ...widget, id: instanceId(layout.id, widget.id), ...(widget.topic === CAMERAS && !widget.camera && layout.camera ? { camera: { ...layout.camera } } : {}) };
  }));
  if (new Set(cards.map(card => (card as { id: string }).id)).size !== cards.length) throw new HttpError(409, 'Selected Debug layouts have cards that cannot be told apart; change one of them');
  return { cards, overlay: { ...overlay } };
}
