export const NOTICE: string;
export interface StagedVendoredFile { path: string; size: number; sha256: string }
export function stageVendored(id: string, destination: string, options?: { include?: string[]; repo?: string }): Promise<StagedVendoredFile[]>;
