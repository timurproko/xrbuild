// Types of the page's Run settings copy (run-settings-state.js).
export function runFieldValues(view: { platform: string; values: any }, field: string, value: any): any;
export function runGroupValues(values: any, group: 'mouse' | 'render' | 'hands' | 'debug' | 'general', patch: Record<string, unknown>): any;
export interface RunSettingsIO { request(method: string, route: string, body?: unknown): Promise<any>; route(projectId: string): string; changed(projectId: string): void; surface?: 'run' | 'build' }
export interface PageRunSettings {
  ensure(id: string): Promise<any>; reload(id: string, options?: { forReceipt?: boolean }): Promise<any>;
  reloadAll(options?: { forReceipt?: boolean }): Promise<unknown>;
  problem(id: string): Error | null; saving(id: string): boolean; changing(id: string): boolean; view(id: string): any;
  resetReplaced(id: string): Promise<any>;
  resetKept(id: string): ReadonlyArray<{ document: string; reason: string }>;
  edit(id: string, change: (view: any) => any): Promise<any>; clear(id: string): Promise<any>; apply(id: string, presetId: string, revision?: string, working?: string): Promise<any>;
  monitor(id: string, handle: string): Promise<any>; overlay(id: string, enabled: boolean): Promise<any>; platform(id: string, platform: string): Promise<any>;
  library(id: string, edit: object, revision?: string): Promise<any>; receipt(id: string): Promise<{ platform: string; revision: string }>;
}
export function discardRetiredRunChoices(storage?: Pick<Storage, 'length' | 'key' | 'removeItem'>): void;
export function createRunSettings(io: RunSettingsIO): PageRunSettings;
