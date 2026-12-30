import type { PanelState } from '../../state/panel-store.ts';

export declare function $(selector: '#job-progress'): HTMLDialogElement;
export declare function $(selector: string): HTMLElement;
export declare function esc(value: unknown): string;
export declare function projectUrl(id: string): string;
export declare let initialNavigationRequest: { page: string | null } | undefined;
export declare let state: PanelState;
export declare function init(): void;
