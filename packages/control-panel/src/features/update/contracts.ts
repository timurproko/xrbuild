import type { UpdateStatus } from '../../update.ts';

export interface UpdateRoutePort {
  available(): unknown;
  status(): Promise<UpdateStatus & { updating: boolean; queued: boolean }>;
  start(): Promise<{ status: number; body: unknown }>;
}
