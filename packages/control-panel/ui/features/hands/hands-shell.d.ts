export interface HandsShellOptions {
  setHost(element?: HTMLElement, win?: Window): void;
  autoFullscreen?: {
    label: string;
    status(): Promise<{ allowed?: boolean; [field: string]: unknown }>;
    allow(): Promise<unknown>;
    disallow(): Promise<unknown>;
  };
}

export function mountHandsShell(view: HandsShellOptions): () => void;
