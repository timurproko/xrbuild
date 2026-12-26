import type { HTMLAttributes } from 'react';
import type { PluginServicesAvailability } from '../../../src/plugin-services-availability.ts';
import { Button, Notice } from '../../design-system/components/index.ts';

export const servicesNeedRestart = (services: PluginServicesAvailability) => services.servicesAbsent === true && services.servicesRecovery === 'restart';

/** A capability the panel cannot check yet, with recovery only when it requires a restart. */
export function ServicesNotice({ restart, checking, unavailable, onRestart, ...row }: Omit<HTMLAttributes<HTMLDivElement>, 'title'> & {
  restart: boolean; checking: string; unavailable: string; onRestart(): void;
}) {
  return <Notice {...row} tone={restart ? 'warn' : 'neutral'} message={restart ? unavailable : checking}
    value={restart ? <Button size="sm" onClick={onRestart}>Restart</Button> : undefined} />;
}
