import type { HTMLAttributes } from 'react';
import type { PluginServicesAvailability } from '../../../src/plugin-services-availability.ts';
import { Button, Item } from '../../design-system/components/index.ts';

export const servicesNeedRestart = (services: PluginServicesAvailability) => services.servicesAbsent === true && services.servicesRecovery === 'restart';

/** A capability the panel cannot check yet, with recovery only when it requires a restart. */
export function ServicesNotice({ restart, checking, unavailable, onRestart, ...row }: HTMLAttributes<HTMLDivElement> & {
  restart: boolean; checking: string; unavailable: string; onRestart(): void;
}) {
  return <Item {...row} role="status" tone={restart ? 'warn' : 'neutral'} message={restart ? unavailable : checking}
    value={restart ? <Button size="sm" onClick={onRestart}>Restart</Button> : undefined} />;
}
