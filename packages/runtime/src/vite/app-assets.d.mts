export declare const APP_ASSETS_FOLDER: 'assets';
export declare function assetType(file: string): string;
export declare function shipsAsAsset(name: string): boolean;
export declare function listAppAssets(dir: string): string[];
export declare function assetFile(dir: string, base: string, request: string | undefined): string | null;
/** Serves the app's assets/ folder in the dev server and ships it as dist/assets/ in the build. */
export declare function appAssets(options?: { folder?: string }): { name: string; [hook: string]: unknown };
/** Emits upstream notices alongside a bundled AO chunk without enabling the app asset folder. */
export declare function renderDependencyNotices(): { name: string; [hook: string]: unknown };
export default appAssets;
