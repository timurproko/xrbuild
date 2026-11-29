import { validDeclaration, validDebugData, DEBUG_MAX_PAYLOAD_BYTES, DEBUG_MAX_TOPICS, type DebugDeclaration, type DebugData, type DebugValue } from './protocol.ts';
export type AppDebugDeclaration = Omit<DebugDeclaration, 'op' | 'topic'>;
export interface DebugPublisherChannel {
  readonly debugWatched: ReadonlySet<string>;
  sendDebug(message: DebugDeclaration | DebugData): boolean;
}
/** Data-only app topics. The Debug module owns their cards. Available as runtime.debug, including outside a host. */
export class AppDebug {
  private readonly declarations = new Map<string, DebugDeclaration>();
  private readonly channel: DebugPublisherChannel | null;
  private readonly now: () => number;
  constructor(channel: DebugPublisherChannel | null, now: () => number = () => performance.now()) {
    this.channel = channel; this.now = now;
  }
  private checkTopic(topic: string): void {
    if (typeof topic !== 'string' || !topic.startsWith('app.')) throw new TypeError('App debug topics must be in the app.* namespace');
  }
  private checkSize(message: DebugDeclaration | DebugData): void {
    if (new TextEncoder().encode(JSON.stringify(message)).length > DEBUG_MAX_PAYLOAD_BYTES) throw new TypeError('Debug payload exceeds 16 KiB');
  }
  /** Declare once; the channel replays this declaration after reconnecting. Invalid declarations throw TypeError. */
  declare(topic: string, declaration: AppDebugDeclaration): boolean {
    this.checkTopic(topic);
    const message = { ...declaration, op: 'declare' as const, topic };
    if (!validDeclaration(message)) throw new TypeError('Invalid app debug declaration: check topic, title, group, kind and fields');
    this.checkSize(message);
    if (!this.declarations.has(topic) && this.declarations.size >= DEBUG_MAX_TOPICS) throw new TypeError('Too many app debug topics');
    const copy = structuredClone(message);
    this.declarations.set(topic, copy);
    return this.channel?.sendDebug(copy) ?? false;
  }
  /** Publish finite numbers, short strings or null. Returns false without a host/watcher; invalid values throw. */
  publish(topic: string, values: Record<string, DebugValue>): boolean {
    this.checkTopic(topic);
    if (!this.declarations.has(topic)) throw new TypeError('Declare the app debug topic before publishing');
    const message = { op: 'data' as const, topic, t: this.now(), values };
    if (!validDebugData(message)) throw new TypeError('Invalid app debug values: use finite numbers, strings up to 200 characters or null');
    this.checkSize(message);
    if (!this.channel?.debugWatched.has(topic)) return false;
    return this.channel.sendDebug(structuredClone(message));
  }
}
