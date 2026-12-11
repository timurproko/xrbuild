## Context

Slice A of approved PR 178 starts from main e9ff41c5 (merged PR 179), pinned to recorded-input contract revision 4. The common broker already owns selection, leases, timelines, activity, deadlines, credit and receipt matching; none of those are reimplemented. No production native adapter exists yet.

## Goals / Non-Goals

Goals: core-owned run/document/child authority; honest registered-adapter support intersected with immutable launch policy; all-or-none source gate acquisition with acknowledged rollback; exact adoption/control/consumption receipt roles. Non-goals: slice B's native lane, event scheduling, readers, kind implementations, UI, OS injection, application-state rewind or hardware starts. Synthetic gates certify transactions, not physical input or CEF default actions.

## Decisions

1. Native authority takes a core-supplied run identity and exact root/approved-child routes, never arbitrary launch context claims. It binds the actual browser and main frame plus a private context nonce from the native lane's required cryptographic factory; a guessed generation alone is never authorization. Native CEF lifecycle callbacks revoke document generations on navigation, address change, document replacement, renderer loss and close. The policy also exposes generation-checked context-loss revocation. Slice B will instantiate/configure this optional authority, carry grants through a scoped lane and forward renderer context-release notifications into that hook; the existing mesh bridge is not authorization.
2. The panel authority is core-only and receives trusted host lifecycle observations. It mints opaque target/run/consumer identities, permits only configured root/child routes and retires the previous document rather than transferring leases. Registration requires that exact current permit. Ordinary browser, package, foreign browser/frame and stale grants are rejected; extensions retain only the existing operation facade.
3. Consumer request/ACK interfaces move to the existing browser-safe normalized contract, with compatibility type re-exports from the panel. This avoids private copies and lets the runtime consumer implement exactly the merged broker seam.
4. Runtime kind gates are explicit registered sinks. Their declarations, not built-in codecs or host flags, establish support. All descriptors are validated before mutating gates. Each admitted kind is synchronously gated once in the same serialized turn even with several tracks, before awaiting any adapter reset. Operations serialize independently of render ticks; release/retirement revoke the active generation immediately. Each sink must honor abort/generation before side effects. Reset/adoption ACK follows every sink's completion. Failure keeps tentative gates owned until acknowledged cleanup; unverified cleanup never reports live or grants another lease.
5. The common broker still computes automatic projection and enforces five-second wall deadlines. The consumer does not create clocks, retries, queues of clip data or files. Applied ACKs echo exact identity, role, sequence and ordered track set. Source support remains empty until real sinks and the native lane are connected in later slices.

## Risks / Trade-offs

- Trusted lifecycle entry points must never be exposed as plugin/browser APIs. Native and panel policy tests exercise forged/stale identities; real CEF lane integration is explicitly slice B acceptance.
- An asynchronous sink ignoring cancellation cannot be certified safe; require cancellation-aware serialized gate methods and retain cleanup failure. No generic helper proves native cancellation/default-text fidelity.
- Exact URL matching intentionally refuses redirects/unknown routes; child permission tables are supplied by core, not derived from query parameters.
- No physical recording exists yet; use only the shared synthetic fixtures.

## Validation

Focused runtime consumer, panel authority/broker and native policy tests cover root/child membership, foreign/main-frame mismatches, epoch retirement, all-supported selection, disabled/unavailable refusal before gating, delayed applied receipts, rollback/cleanup failures and cancellation during adoption. Run shared applicable conformance cases at the real consumer seam; run existing recorded-input foundation tests and focused surface/type/name checks. Do not run full local suites or start a tracker.

## Follow-on wiring

B instantiates the native authority using the resolved managed launch's exact route/policy table, forwards trusted lifecycle grants into the panel authority, binds the runtime consumer to its authenticated ordered lane and tests real CEF contexts. E/C/D register only their implemented hand/mouse/keyboard/text sinks. A alone intentionally has no production target/capability advertisement.
