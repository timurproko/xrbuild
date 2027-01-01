export declare function loadHost(options?: { quiet?: boolean; required?: boolean }): Promise<void>;
export declare function loadPlugins(options?: { quiet?: boolean; required?: boolean }): Promise<void>;
export declare function loadProjects(afterDiscovery?: boolean): Promise<void>;
export declare function syncEmptyProjectUi(): void;
export declare const knownProjectsAnswer: () => unknown;
export declare function showKnownProjects(answer: unknown): Promise<void>;
