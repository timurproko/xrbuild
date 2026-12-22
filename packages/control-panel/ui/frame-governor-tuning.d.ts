export type GovernorTuningKey = 'frameGovernorMinFps' | 'frameGovernorTargetHz';
export interface GovernorTuningSetting {
  readonly key: GovernorTuningKey;
  readonly label: string;
  readonly unit: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly default: number;
  readonly tooltip: string;
}
export const GOVERNOR_TUNING: readonly GovernorTuningSetting[];
export function isGovernorTuning(setting: GovernorTuningSetting, value: unknown): value is number;
export function governorTuningPosition(setting: GovernorTuningSetting, value: unknown): number | undefined;
