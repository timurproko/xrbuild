import type { PackagerSetupStatus, PackagerSetupStep } from '../../shared/models/package-setup.ts';

export function packageChecklistHtml(status: PackagerSetupStatus, accepted?: Set<string>): string;
export function openPackageSetupChecklist(options: {
  label: string;
  status: PackagerSetupStatus;
  refresh: () => Promise<PackagerSetupStatus | null>;
  install: (step: PackagerSetupStep, accepted: boolean) => Promise<PackagerSetupStatus | null>;
  refreshOnOpen?: boolean;
  untilAborted?: AbortSignal;
  document?: Document;
}): Promise<boolean>;

export function drawPackageSetupRows(host: HTMLElement, status: PackagerSetupStatus, accepted: Set<string>, locked: boolean,
  install: (step: PackagerSetupStep, accepted: boolean) => void): void;
