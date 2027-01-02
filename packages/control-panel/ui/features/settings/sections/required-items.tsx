import type { ReactElement } from 'react';
import { Notice } from '../../../design-system/components/index.ts';
import type { RequiredItem, RequiredItemState } from '../../../shared/models/required-items.ts';
import { VoiceModels } from './voice-models.tsx';

/** The view of each kind of required item XR Build gets ready, by its id, drawn in the small tab the library names. */
const VIEWS: Record<string, (props: { projectId: string; library: string }) => ReactElement> = { 'voice-models': VoiceModels };
const WORDS: Record<RequiredItemState, string> = { needed: 'not ready', 'in-progress': 'getting ready', ready: 'ready', failed: 'failed' };

/** One item a library requires, in its small tab: its own view, or for a kind without one, its name and state. */
export function RequiredItemView({ projectId, library, item, found }: { projectId: string; library: string; item: { id: string; label: string }; found: RequiredItem | null }) {
  const View = VIEWS[item.id];
  if (View) return <View projectId={projectId} library={library} />;
  if (!found) return null;
  return <Notice data-required-item={item.id} tone={found.state === 'ready' ? 'ok' : found.state === 'in-progress' ? 'info' : 'warn'}
    message={`${item.label}: ${found.detail ?? WORDS[found.state]}`} />;
}
