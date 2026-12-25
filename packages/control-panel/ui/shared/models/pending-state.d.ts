export interface PendingState {
  readonly pending: boolean | null;
  readonly confirmed: boolean;
  readonly value: boolean;
  request(next: boolean): boolean;
  fail(): void;
  sync(value: unknown): { value: boolean; locked: boolean; settled: boolean };
}
export function pendingState(initial?: boolean): PendingState;
