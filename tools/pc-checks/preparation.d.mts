type Exec = (file: string, args: string[], options: object) => Promise<{ stdout: string; stderr: string }>;
export function panelRequest(port: number, method: string, route: string, body?: unknown, timeoutMs?: number): Promise<any>;
export function copyFolder(appId: string): string;
export function isTestCopy(projectId: string): boolean;
export function prepareAppCopy(options: { port: number; app: string; log?: (line: string) => void }): Promise<{ id: string; dir: string; folder: string; label: string }>;
export function preparedFolder(workspace: string): string;
export function buildTestPackage(options: { port: number; workspace: string; projectsRoot: string; log?: (line: string) => void; watchPackage?: (projectId: string, line: (text: string) => void) => () => void; sleep?: (ms: number) => Promise<unknown> }): Promise<{ apk: string; sha256: string; version: string }>;
/** Runs the panel's package job for a project and follows it to its end; throws, logging its lines, when it did not finish. */
export function packageJob(run: { port: number; id: string; log: { record(text: string): void } }, api: (port: number, method: string, route: string, body?: unknown, timeoutMs?: number) => Promise<any>, sleep: (ms: number) => Promise<unknown>, receipt: unknown, version: string, watchPackage?: (projectId: string, line: (text: string) => void) => () => void): Promise<any>;
export function fileSha256(file: string): Promise<string>;
export function usbQuest(adb: string, exec?: Exec): Promise<{ serial: string } | { problem: string }>;
export function installedTestVersion(adb: string, serial: string, exec?: Exec): Promise<string | null>;
export function installTestPackage(options: { adb: string; serial: string; apk: string; version: string; log?: (line: string) => void; exec?: Exec }): Promise<void>;
/** The adb the workspace's Headset setup recorded; throws when its record is missing. */
export function headsetPackageAdb(workspace: string): Promise<string>;
