import { Badge, Flex, Icon, tip } from '../../design-system/components/index.ts';
import { refreshCableConnection, useHeadset } from './headset-link.ts';

function useQuest() {
  const headset = useHeadset(), quest = headset.status?.quest;
  const label = headset.cableRefreshing || !headset.status ? 'Refreshing' : quest?.asleep ? 'Asleep' : quest ? 'Connected' : 'Disconnected';
  return { ...headset, quest, label, tone: quest?.asleep ? 'warn' as const : quest ? 'ok' as const : 'neutral' as const };
}

/** After a Headset platform choice: whether the Quest a run starts on is connected. Its name, or why it is not, shows on hover. */
export function HeadsetStatus() {
  const { status, connection, cableRefreshing, quest, label, tone } = useQuest();
  const retry = connection === 'cable' && !!status && !quest;
  return <Flex as="span" role="status" aria-live="polite" style={{ gap: 'var(--ds-space-chip)' }}>
    <Badge tone={tone} data-headset-status="" data-connected={quest ? '' : undefined}
      action={retry ? { run: () => void refreshCableConnection(), busy: cableRefreshing } : undefined}
      aria-label={retry ? `${label}. Refresh USB connection` : undefined} {...tip(retry ? 'Refresh USB connection' : quest?.name ?? status?.reason ?? undefined)}>
      {label}{retry ? <Icon name="refresh" size="sm" /> : null}
    </Badge>
    {status?.quest && status.runtime ? <Badge tone={status.runtime.installed ? 'ok' : 'neutral'} data-headset-runtime=""
      {...tip(status.runtime.installed ? 'XR Build Dev installed on this Quest' : status.runtime.reason ?? 'XR Build Dev is not installed on this Quest')}>Runtime</Badge> : null}
  </Flex>;
}

/** The same Quest connection as one badge, in a list of what a run needs. */
export function HeadsetNeed() {
  const { label, tone } = useQuest();
  return <Badge tone={tone}>{label}</Badge>;
}
