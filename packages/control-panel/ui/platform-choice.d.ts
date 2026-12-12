export interface PlatformManifest { target?: string; platform?: string; display?: string; input?: string; inputs?: string[]; plugins?: Record<string, unknown>; platformSettings?: Record<string, object> }
export function platformChoiceOf(manifest: Pick<PlatformManifest, 'target' | 'platform'> | null | undefined): string;
export function selectPlatform<T extends PlatformManifest>(manifest: T, choice: string): T;
export function switchRunSettings<T extends PlatformManifest>(previous: T, next: T, choice: string): T;
export function refreshedDesktopDisplay(manifest: PlatformManifest, monitors: Array<{ index: number; primary?: boolean }>): string | null;
export function platformChoices(manifest: PlatformManifest, plugins?: object | null, surface?: string): { options: string[]; labels: Record<string, string>; selected: string; warning: string };
