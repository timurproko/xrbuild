// Types of the shared portable Run adapter (portable-run-adapter.js).
import type { PortableRunValues, RunPlatform } from '../../../src/portable-run-values.ts';
import type { HeadsetSettings, Manifest } from '../../../src/projects.ts';
import type { PlatformSlotMapping } from './platform-order.ts';

type Surface = 'run' | 'build' | 'publish';
export const RUN_SLOTS: Readonly<Record<RunPlatform, string>>;
export function runPlatformChoiceOn(platform: RunPlatform, surface?: Surface, mapping?: PlatformSlotMapping): string | null;
export function runPlatformOn(choice: string, surface?: Surface, mapping?: PlatformSlotMapping): RunPlatform | null;
export function runPlatformSeed(choice: string): RunPlatform;
export function runSettingsChoice(manifest: Pick<Manifest, 'target' | 'platform'>, platform: RunPlatform): string;
export function buildChoice(manifest: Pick<Manifest, 'target' | 'platform'>): string;
export function buildPlatformOf(choice: string): RunPlatform;
export function buildPlatform(manifest: Pick<Manifest, 'target' | 'platform'>): RunPlatform;
export function applicableValues(platform: RunPlatform, target: string, values: PortableRunValues, takesHand: boolean): PortableRunValues;
export function manifestOn(manifest: Manifest, choice: string): Manifest;
export function effectivePortableValues<T extends PortableRunValues>(values: T, known?: readonly string[] | null): T;
export function samePortableValues(a: PortableRunValues | undefined, b: PortableRunValues | undefined, known?: readonly string[] | null): boolean;
export function matchingPortablePreset<T extends { id: string; values: PortableRunValues }>(list: readonly T[] | undefined, values: PortableRunValues, previousId?: string, known?: readonly string[] | null, matchOrder?: readonly string[]): T | null;
export function logicalDisplay(name: string | undefined): 'desktop' | `provider:${string}`;
export function displayNameOf(choice: string, names?: readonly string[]): string;
export function headsetValues(manifest: Pick<Manifest, 'headset'> | null | undefined, general?: { inputs?: readonly string[]; handRay?: boolean; controllerModels?: HeadsetSettings['controllerModels']; mode?: HeadsetSettings['mode'] }, pointer?: HeadsetSettings['pointer']): HeadsetSettings;
export function projectPortableValues(platform: RunPlatform, manifest: Manifest, values?: PortableRunValues, options?: { displayNames?: readonly string[] }): { manifest: Manifest; flat: boolean | undefined; fullscreen: boolean | undefined };
