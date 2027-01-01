export declare const ENTER_IN_HEADSET: string;
export declare const runStatusTone: (label: string) => string;
export declare function runDotPhase(label: string): 'running' | 'paused' | 'stopping' | 'launching';
export declare function setHeaderRunStatus(element: HTMLElement, label: string, detail?: string): void;
