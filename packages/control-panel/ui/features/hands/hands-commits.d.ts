export function handsWriteQueue(): <T>(task: () => Promise<T>) => Promise<T>;
export function commitHandsFields(options: { base: any; changes: any; load: () => Promise<any>; save: (current: any, changes: any) => Promise<any>; read: (data: any) => unknown }): Promise<any>;
