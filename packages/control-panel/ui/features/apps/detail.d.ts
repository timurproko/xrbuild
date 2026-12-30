export declare function openWithStatus(button: HTMLButtonElement, work: () => Promise<unknown>): Promise<unknown>;
export declare function refreshPackageSetup(project: { id: string; packaging: { platform: string; setupSupported?: boolean } }): Promise<unknown>;
