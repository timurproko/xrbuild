export function pendingSwitch(input: HTMLInputElement, options: {
  commit: (next: boolean) => Promise<unknown>;
  label?: HTMLElement | null;
  labels?: [string, string];
  onPending?: (next: boolean | null) => void;
  onError?: (error: unknown) => void;
}): { readonly pending: boolean | null; readonly value: boolean; sync(value: boolean, options?: { disabled?: boolean }): boolean };
