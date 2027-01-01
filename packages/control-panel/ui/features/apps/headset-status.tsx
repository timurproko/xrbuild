import { Badge, Flex, Icon, tip } from '../../design-system/components/index.ts';
import { refreshCableConnection, useHeadset } from './headset-link.ts';

/** The Quest's connection as its badge words it (Connected, Asleep, Disconnected or Refreshing), with its tone. */
export function useQuest() {
  const headset = useHeadset(), quest = headset.status?.quest;
  const label = !headset.status ? 'Refreshing' : quest?.asleep ? 'Asleep' : quest ? 'Connected' : 'Disconnected';
  return { ...headset, quest, label, tone: quest?.asleep ? 'warn' as const : quest ? 'ok' as const : 'neutral' as const };
}

/**
 * The Quest's connection as one badge: Connected, Asleep, Disconnected or Refreshing. Over USB with no Quest found it is
 * a button that refreshes the USB connection: only its icon spins meanwhile, so its words and width stay. Otherwise its
 * name, or why it is not connected, shows on hover.
 */
function QuestBadge() {
  const { status, connection, cableRefreshing, quest, label, tone } = useQuest();
  const retry = connection === 'cable' && !!status && !quest;
  return <Badge tone={tone} data-headset-status="" data-connected={quest ? '' : undefined}
    action={retry ? { run: () => void refreshCableConnection(), busy: cableRefreshing } : undefined}
    aria-label={retry ? `${label}. ${cableRefreshing ? 'Refreshing' : 'Refresh'} USB connection` : undefined} {...tip(retry ? 'Refresh USB connection' : quest?.name ?? status?.reason ?? undefined)}>
    {label}{retry ? <Icon name="refresh" size="sm" /> : null}
  </Badge>;
}

/**
 * After a Headset platform choice: whether the Quest a run starts on is connected, and whether XR Build Dev is on it. While
 * its status is read, nothing shows here (the Quest connection's spinner does) and screen readers hear Refreshing.
 */
export function HeadsetStatus() {
  const { status } = useQuest();
  return <Flex as="span" role="status" aria-live="polite" style={{ gap: 'var(--ds-space-chip)' }}>
    {status ? <QuestBadge /> : <span className="ds-visually-hidden">Refreshing</span>}
    {status?.quest && status.runtime ? <Badge tone={status.runtime.installed ? 'ok' : 'neutral'} data-headset-runtime=""
      {...tip(status.runtime.installed ? 'XR Build Dev installed on this Quest' : status.runtime.reason ?? 'XR Build Dev is not installed on this Quest')}>Runtime</Badge> : null}
  </Flex>;
}

/** The same Quest connection, refresh included, in a list of what a run needs. */
export function HeadsetNeed() {
  return <QuestBadge />;
}
