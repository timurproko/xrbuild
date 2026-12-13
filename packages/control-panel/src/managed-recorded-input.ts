// Core-only authority. Never place lifecycle/registration methods on extension or HTTP facades.
import { randomUUID } from 'node:crypto';
import { recordedInputAssert as check, recordedInputCopy, type RecordedInputConsumer, type RecordedInputTarget } from '@app/runtime/recorded-input';
import { RecordedInputBroker } from './recorded-input.ts';

export interface ManagedInputRoute { url: string; appId: string; surfaceId: string; label: string; enabledKinds: string[] }
/** Supplied by the scoped native lane AFTER checking real CEF callback identities, not a page payload. */
export interface ManagedInputDocumentObservation {
  runEpoch: string; browserId: number; frameId: string; documentGeneration: number; url: string; isMainFrame: boolean;
}
export interface ManagedInputPermit {
  targetId: string; targetEpoch: string; consumerEpoch: string; surfaceId: string; enabledKinds: string[];
}
interface Current {
  permit: ManagedInputPermit; route: ManagedInputRoute; generation: number;
  registration?: ReturnType<RecordedInputBroker['registerTarget']>; descriptor?: RecordedInputTarget;
}
const text = (s: unknown) => typeof s === 'string' && s.length > 0 && s.length <= 160 && !/[\x00-\x1f\x7f]/.test(s);
const validRoute = (r: ManagedInputRoute) => r && [r.appId,r.surfaceId,r.label].every(text) && typeof r.url === 'string' && r.url.length > 0 && r.url.length <= 8192 && Array.isArray(r.enabledKinds) && r.enabledKinds.length <= 32 && r.enabledKinds.every(text) && new Set(r.enabledKinds).size === r.enabledKinds.length;
/** One explicitly managed run; construction itself neither creates targets nor starts hardware. */
export class ManagedRecordedInputAuthority {
  readonly targetId = randomUUID();
  readonly runEpoch: string;
  private routes: ManagedInputRoute[];
  private current?: Current;
  private generation = 0;
  private closed = false;
  private paused: boolean;
  private cleanup: Promise<boolean> = Promise.resolve(true);
  private retiring = new Map<string, NonNullable<Current['registration']>>();
  private readonly broker: RecordedInputBroker;
  private readonly browserId: number;
  constructor(broker: RecordedInputBroker, browserId: number,
    options: { runEpoch: string; root: ManagedInputRoute; children?: ManagedInputRoute[]; paused?: boolean }) {
    this.broker = broker; this.browserId = browserId;
    check(Number.isSafeInteger(browserId) && browserId > 0 && text(options.runEpoch), 'invalid-managed-run');
    this.runEpoch = options.runEpoch; this.paused = options.paused ?? false;
    this.routes = recordedInputCopy([options.root, ...(options.children ?? [])], 262144);
    check(this.routes.length <= 32 && new Set(this.routes.map(r => r.url)).size === this.routes.length, 'invalid-managed-route');
    for (const r of this.routes) check(validRoute(r), 'invalid-managed-route');
  }
  /** Called only by trusted core policy after an authenticated actual-native observation. */
  approveNextDocument(value: ManagedInputRoute) {
    check(!this.closed && !this.current, 'consumer-not-retired');
    const r = recordedInputCopy(value, 16384); check(validRoute(r), 'invalid-managed-route');
    const root = this.routes[0];
    if (r.url === root.url) { check(r.appId === root.appId && r.surfaceId === root.surfaceId && r.label === root.label && JSON.stringify(r.enabledKinds) === JSON.stringify(root.enabledKinds), 'invalid-managed-route'); return; }
    this.routes = recordedInputCopy([root, r], 262144);
  }
  observeDocument(value: ManagedInputDocumentObservation): ManagedInputPermit | null {
    const o = recordedInputCopy(value, 16384);
    check(!this.closed && o.runEpoch === this.runEpoch && o.browserId === this.browserId && o.isMainFrame === true && text(o.frameId), 'unmanaged-document');
    check(Number.isSafeInteger(o.documentGeneration) && o.documentGeneration > this.generation, 'consumer-retired');
    this.retireCurrent(); this.generation = o.documentGeneration;
    const route = this.routes.find(r => r.url === o.url); if (!route) return null;
    const permit = recordedInputCopy({ targetId: this.targetId, targetEpoch: this.runEpoch, consumerEpoch: randomUUID(), surfaceId: route.surfaceId, enabledKinds: route.enabledKinds }, 8192);
    this.current = { permit, route, generation: o.documentGeneration }; return permit;
  }
  /** The permit is an object-identity capability minted by this core instance, never deserialized. */
  async registerConsumer(permit: ManagedInputPermit, support: RecordedInputTarget['supported'], consumer: RecordedInputConsumer, stateRecords?: 1, inputFrontiers?: 1, kindResults?: 1) {
    check(await this.cleanup, 'cleanup-unverified');
    const current = this.owned(permit); check(!current.registration, 'consumer-conflict');
    const declared = recordedInputCopy(support, 32768);
    check(Array.isArray(declared) && declared.length > 0 && declared.length <= 32, 'no-supported-tracks');
    // Ignore reported enabled flags: the current core launch policy is the only input-policy authority.
    const supported = declared.map(s => ({ ...s, enabled: current.route.enabledKinds.includes(s.kind) }));
    const descriptor: RecordedInputTarget = { targetId: permit.targetId, targetEpoch: permit.targetEpoch, consumerEpoch: permit.consumerEpoch, surfaceId: permit.surfaceId,
      label: current.route.label, kind: 'managed-app', running: true, paused: this.paused, supported, ...(stateRecords === 1 ? { stateRecords } : {}), ...(inputFrontiers === 1 ? { inputFrontiers } : {}), ...(kindResults === 1 ? { kindResults } : {}) };
    current.registration = this.broker.registerTarget(descriptor, consumer); current.descriptor = descriptor;
  }
  setPaused(paused: boolean) {
    check(!this.closed && typeof paused === 'boolean', 'target-retired'); this.paused = paused;
    const c = this.current; if (c?.registration && c.descriptor) { c.descriptor = { ...c.descriptor, paused }; c.registration.update(c.descriptor); }
  }
  /** Only the exact native consumer may update its adapter availability. Policy remains pinned. */
  updateSupport(permit: ManagedInputPermit, support: RecordedInputTarget['supported'], stateRecords?: 1, inputFrontiers?: 1, kindResults?: 1) {
    const c = this.owned(permit); check(c.registration && c.descriptor, 'consumer-retired');
    const { stateRecords: _old, inputFrontiers: _frontiers, kindResults: _results, ...base } = c.descriptor;
    const next: RecordedInputTarget = { ...base, supported: recordedInputCopy(support, 32768).map(s => ({ ...s, enabled: c.route.enabledKinds.includes(s.kind) })), ...(stateRecords === 1 ? { stateRecords } : {}), ...(inputFrontiers === 1 ? { inputFrontiers } : {}), ...(kindResults === 1 ? { kindResults } : {}) };
    c.registration.update(next); c.descriptor = next;
  }
  loseDocument(generation: number) { if (this.current?.generation === generation) { this.retireCurrent(); return this.cleanup; } }
  /** Actual native context/transport loss, distinct from retirement with a reachable cleanup path. */
  unreachableConsumer(consumerEpoch: string) {
    if (this.current?.permit.consumerEpoch === consumerEpoch) this.retireCurrent();
    this.retiring.get(consumerEpoch)?.consumerLost();
  }
  async retire() { this.closed = true; this.retireCurrent(); return this.cleanup; }
  private owned(permit: ManagedInputPermit) {
    check(!this.closed && this.current?.permit === permit, 'consumer-retired'); return this.current;
  }
  private retireCurrent() {
    const current = this.current; this.current = undefined;
    if (!current?.registration) return;
    current.registration.retire();
    // An applied release may still await live resync. Keep the barrier pending until the
    // broker verifies ownership removal; only a genuine cleanup failure quarantines the run.
    const completion = current.registration.whenCleanupComplete();
    this.retiring.set(current.permit.consumerEpoch, current.registration);
    void completion.then(() => this.retiring.delete(current.permit.consumerEpoch));
    this.cleanup = Promise.all([this.cleanup, completion]).then(([prior, verified]) => prior && verified, () => false);
  }
}
