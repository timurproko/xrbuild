export interface FollowedLog { show(text: string): void; toEnd(): void; sync(): void }
export function followLog(pre: HTMLElement): FollowedLog;
export function installLogFollowing(root?: Document | Element): () => void;
export function readJobLog(origin: string, job: { id?: number; lines?: string[] } | null | undefined, fallback?: string): Promise<string>;
export function positionActionPill(button: HTMLElement, pill: HTMLElement): void;
export function showCopyStatus(button: HTMLElement, ok?: boolean): void;
export function copyWithStatus(button: HTMLElement, read: () => string | Promise<string>): Promise<boolean>;
export function jobLogCopyHandler(button: HTMLElement, read: () => string | Promise<string>): (event: Event) => Promise<void>;
export function installJobLogCopy(button: HTMLElement, read: () => string | Promise<string>): () => void;
