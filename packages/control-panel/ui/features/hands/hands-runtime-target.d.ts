/** A request to the Hands API; the answer type is the caller's (the page's snapshot by default). */
export type HandsRequest = <T = import('./hands-types.ts').HandsSnapshot>(method: string, body?: unknown, endpoint?: string) => Promise<T>;

export function handsRuntimeRequests(send: HandsRequest): HandsRequest;

export interface MovedPreset {
  request(endpoint: string, body: unknown): { endpoint: string; body: unknown; redirected: boolean };
  epoch(): number;
  note(edited: string, to: string, started: number): boolean;
  answer<T>(data: T, redirected: boolean): T;
  clear(): void;
  adopt(id: string): void;
}

export function movedPreset(): MovedPreset;
