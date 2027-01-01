export declare function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T>;
export declare function action<Args extends unknown[], Result>(handler: (...args: Args) => Promise<Result>): (...args: Args) => Promise<Result | undefined>;
export declare function ask(options: {
  title: string;
  message: string;
  input: { label: string; hint: string; value: string };
  ok: string;
  cancel: string;
  validate(value: string): Promise<string> | string;
}): Promise<string | null>;
export declare let activity: any;
export declare let runSettings: any;
export declare let buildSettings: any;
export declare function knownProjectIcons(): unknown;
export declare function seedProjectIcons(known: unknown): void;
