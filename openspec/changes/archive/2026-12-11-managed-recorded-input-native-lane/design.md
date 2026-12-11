## Context

Approved slice B follows A on current main eba0c9c6. PR 178 remains the umbrella. PR 183's authority, atomic consumer and eventual cleanup completion are consumed directly, as are PR 179's common coordinator and revision-4 normalized contract. Native typed delivery is absent today; production kind adapters remain later slices.

## Goals / Non-Goals

Goals: a real core-to-native-to-runtime consumer lane, exact document authority, bounded ordered data, independent cancellation/controls and applied receipts. Non-goals: actual hand/mouse/key/text sinks, hardware/capture, clip files/readers/scheduling, recorder UI, application-state rewind or arbitrary unmanaged/package/browser admission. Synthetic kind sinks certify transport transactions, not native input fidelity.

## Decisions

1. Use a separate native loopback session, with core-issued run/role authentication delivered only through the owned host launch bootstrap. Credentials never enter URLs, clips, page globals or routine logs. Ambient bootstrap state is stripped from unrelated child processes. Endpoint markers are not trusted peers: role/run/counter-bound HMAC authenticates both directions without disclosing the bootstrap key to a spoofed endpoint. Discovery/old hosts/empty registries create no replay target.
2. Reuse the native socket framing/authentication machinery with explicit per-session bounds, without changing ordinary pose newest-wins behavior. The recorded lane owns one global data request and one reserved control/reset/cancel slot; native lifecycle/receipt output has an independently finite bound. Transport admission/ACK is not consumer consumption.
3. Native CEF callbacks establish actual browser/main-frame/context identity. A private renderer bridge captures its V8 context and nonce; delayed old releases cannot retire a replacement. Page code cannot choose browser/frame/run authority. The panel resolves root/Launcher-child identity and enabled kinds from its own managed launch/catalog policy, approves the exact observed URL through the authenticated native control path, and reuses A's authority for registration. Return/query metadata is context to validate, never authorization by itself.
4. Runtime bridge calls the actual ManagedRecordedInputConsumer with shared immutable request/ACK types. It runs outside requestAnimationFrame, fences cancelled operations before effects and echoes exact roles/identities/sequences only after adapter application. No adapter is registered by codec presence or host flags. Native/SDK test fixtures use explicit test-only sinks, not production switches.
5. The common broker owns credit/order, lease/timeline, activity and five-second wall deadlines. The lane neither creates a second scheduler/clock nor retries uncertain delivery. Normalized mapping/time/provenance is retained; later kind adapters must prove their actual clock/sink semantics before advertising a mode.
6. Navigation/context loss/host loss disconnect or retire old work, never reconnect/transfer the lease. A retired consumer can only finish exact cleanup/resync, not consume more data. Await A's eventual cleanup proof before admitting a replacement. Unreachable or unverified cleanup stays failed/busy; teardown never fabricates a fresh-live ACK.
7. Extend core-only integration entries deliberately and re-review the native producer pin after the precise source/recipe delta. No second OpenSpec change or private contract/reader copy.

## Risks / Trade-offs

- CEF bridge authority and network role boundaries need real native-context tests; pure/inert ACK tests alone are insufficient.
- Exact child URLs are resolved/approved by core for the actual native document; existing permissive Launcher metadata checks are not a replay grant.
- Only implemented sinks may register support. This lane alone provides no production replay kind; real native default-action, text, pointer and hand semantics remain E/C/D acceptance.
- Lifecycle queues and response bodies must stay bounded under malicious/stalled peers. Overflow/auth/epoch faults retire the lane instead of dropping a selected event or falsely returning credit.

## Validation

Run focused Node transport/launch/policy and shared conformance cases through the actual consumer boundary, plus CEF-free native lane policy tests and a focused real CEF bridge fixture. Cover mixed/equal-time ordering, a blocked first kind, reserved Stop/reset, wrong/late ACK roles, data/nonce/epoch forgery, old context release, navigation/reconnect/child transitions, Pause without rendering, timeout/bounds and unverified cleanup. Reuse common fixtures without claiming adapter/default-text/contact fidelity. Run targeted API/type/name/boundary checks and producer/resource enrollment checks; no full local suite or tracker start.
