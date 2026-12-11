# Design

## Context

See proposal.md for motivation and the dependency/approval boundary. This is native/core plumbing only. The eleven settled decisions in piece 1's archived reference remain unchanged.

Rechecked against merged piece 1 on main, `d1537c1dfdc988e90e4257f268271af42cd1024d` (PR 177):

- `native/host/src/main.cpp` publishes from `sink.hands` into the channel's newest-per-type map. Its per-provider wrapper copies and remaps IDs first; observing only the final sink loses original provider identity/IDs.
- `native/provider-session/main.cpp` calls `session::Frames::publish`; `published_frame.h` validates, optionally excludes malformed hands, and replaces one owned latest packet. Its callback snapshot and the 20-ms sender cannot preserve every publication.
- The headless authenticated socket has exactly one page receiver. Browser raw listeners run after latest-wins transport and do not fire on the paused path. Neither path is suitable for this tap.
- `PanelExtensions` still has an optional capability factory giving each extension an unscoped snapshot; `Panel` supplies no capabilities. It now bounds activation and cleanup to five seconds, aborts pending activation on retirement, cleans late factory results exactly once and prevents repeated failed activations without restart. Plugin API 1.1 pins Node, browser and testing runtime exports.
- Browser run mounts receive immutable `target: {id,generation,active}` and a generation-bound signal; terminal status or replacement fences old setters even when the displayed text stays Running. `run-control-target.js` explicitly separates header lifecycle identity from publication/admission capabilities.
- The merged browser host supplies `host.session.closed`, `unreachable`, `isUnavailable` and `poll`; `panel-poll.js` owns nonoverlapping reads, unavailable backoff and quiet closure. `Panel.maintenanceActivity()` and server restart admission already respect `extensions.busy`, including background work after a request returns. Preserve these shared policies.
- The embedded Record control remains disabled with only `Record` as its tooltip and no unavailability sentence. This backend-only piece must not change its markup, text, enabled state or behavior.
- Existing provider ABI supplies capture time, tracking rate, capabilities and borrowed hands, but no provider publication sequence or packet. Host-channel `seq` is assigned later and mixes message types.
- Existing v1 retained recording/replay promises delivered frames and a frozen profile. It is not replaced. Piece 1's v2 validator already distinguishes sample sequence from `frame.seq` and carries no profile authority.

## Goals / Non-Goals

**Goals:** original pre-drop evidence, bounded owned delivery, honest loss and freshness, read-only extension ownership, deterministic fixture oracles and no second provider lease.

**Non-Goals:** recorder UI or enabled Record, writing files/partials, capture controls/deadlines/duration, home capture/playback activity arbitration, playback admission/clock mapping, changes to presets/correction/mesh, provider ABI or existing live HANDS protocol changes. No hidden synthetic fallback or physical-device claim.

## Decisions

### 1. One shared native collector, two original-callback attachments

Add a CEF-free shared observation component used by the app and worker. In the app, attach at the per-provider callback before ID remapping and before `sink.hands`/channel coalescing; this is the original publication ingress of the managed sink. In Hands, attach before `Frames::publish` replaces or sanitizes anything. The same fixtures must exercise both adapters, not just the collector in isolation.

Capture publication QPC time once at callback entry. Validate header size/count/pointer contract before bounded reads, then clocks, capabilities, IDs, signal flags and all finite coordinates/scores as in the existing worker policy. Do not follow an invalid pointer/count contract or attempt to sandbox arbitrary invalid native addresses. A malformed hand means a raw **gap for the whole publication**, not a filtered sample; the live path independently keeps its existing valid-peer behavior. A genuine count-zero callback is intact data, not a rejection marker.

Copy at most 255 complete 456-byte hand structures, including reserved bytes and optional values even when capabilities are off. Keep frame size, capture time, tracking rate, count and capabilities separately; never copy pointer addresses. Binary bytes are authoritative; decoded convenience values retain signed zero and float round-trip precision. No current geometry/profile enters the tap.

Allocate a dedicated per-source publication-attempt sequence. Serialize admission without waiting: contention fails observation explicitly rather than blocking another callback. Invalid attempts occupy sequence positions and become gaps. Accepted samples are increasing, including equal capture timestamps and repeated poses. Define ordering as collector admission order, not scheduling guesses between concurrent provider threads. Terminal metadata fences any concurrent loser and identifies the last accepted prefix; sequence exhaustion retires before unsafe integer/wire wrap.

The collector does bounded validation/copy only: no networking, plugin callbacks, JSON, disk, waiting allocation or consumer locks on acquisition. Preallocate bounded storage outside callbacks and use try-admission; inability to reserve immediately is terminal observation loss. Existing live path work is not made lossless or queued by this change. Alternatives rejected: observing the latest snapshot misses frames; observing after app ID remapping changes native evidence; calling plugins synchronously lets consumers delay acquisition.

### 2. Separate authenticated ordered observation transport

Use one dedicated loopback raw-observer connection per managed producer process, distinct from the existing live channel and headless page socket. Share the raw transport component between the worker and host. It must not reuse `channel::Server::publish`'s newest-wins map. Start it only as part of an already authorized managed Hand launch/session; discovering a plugin or source starts nothing.

Panel supplies a fresh secret and observer epoch privately: managed-host environment consumed/cleared before browser/provider children, worker stdin bootstrap via its existing supervisor. All inherited ambient raw-observer settings are stripped from unrelated/Hand-off/Debug launches. Announce only a credential-free loopback endpoint/version in a bounded lifecycle receipt consumed before ordinary logs. Require the exact panel Origin, current process-bound token in a first message, protocol version and epoch before publication; one receiver, finite handshake/write deadlines. No credentials in arguments, URLs, profiles or logs. Observer loss never calls the existing page socket's acquisition-stop callback.

Binary events carry current source identity, attempt sequence, original capture/publication clocks and complete raw payload. The raw envelope has its own sequence; an encoded HANDS convenience header uses a separately documented raw-wire sequence. There is **no original provider `frame.seq`** in this ABI: never invent a mixed host-channel sequence or equate it with the dedicated publication counter. Stop before raw-wire u32 exhaustion. Publish frame/space/axes/clock declarations (`panel-metres`, `provider-published`, adjustments false, `x-right,y-up,z-viewer`, `windows-qpc-ms`) and original session/epoch for later v2 writing and PR 179's original-clock provenance; no replay clock is introduced.

Initial fixed limits, advertised by the API:

| Stage | Bound / behavior |
| --- | --- |
| Native collector per process | 64 queued records and 8 MiB payload; at most 32 registered source descriptors; fixed maximum hand storage allocated before callbacks |
| Raw transport | One event in flight, at most 128 KiB binary per event, bounded control records at 16 KiB, ACK only after broker validation/admission |
| Panel broker per producer | 64 records and 8 MiB shared ring, no retained history beyond this ring |
| Extension handles per home | At most 8 handles, one pending read each, one event returned per read; slow cursors retire instead of pinning ring history |
| Lifecycle control | Separate fixed terminal latch and bounded/coalesced rejection ranges; never dependent on a free pose slot |

A maximum native packet is `32 + 456 * 255 = 116312` bytes, leaving room below 128 KiB for a bounded envelope. Native ring fill, admission contention or native-to-broker failure terminates that observation epoch with overflow/transport-loss and last accepted/first missing sequence when known. Subscriber overrun terminates only that subscriber. Terminal is delivered after the accepted ordered prefix; abrupt process loss instead reports the broker-verified prefix and an unknown tail, never fabricated drain completeness. Repeated rejects are compact counted ranges, not an unbounded diagnostic FIFO.

No automatic reconnect can revive a terminal epoch. A later explicit observation attachment may establish a new observation epoch on the same still-owned provider session, without provider restart or lease acquisition; it starts beyond the new high-water mark and cannot repair the lost interval. This keeps overload observable rather than silently continuing a supposedly lossless take. Budgets are bounded capacity, not a claim that arbitrary sustained input is lossless. Measure synthetic representative/maximum-size bursts during implementation; report capacity, bytes, callback duration distribution and overflow boundary, without inventing a hardware latency guarantee.

### 3. Panel source broker and actual capture freshness

Add a neutral broker owned by `Panel`, with adapters in `HostRunner` and `HandSessions`. Register immutable source owner/provider/target/session identity from the launch snapshot and bind native receipts to the expected child/epoch. Managed multiple-provider callbacks remain separate source descriptors and original IDs; no synthesized merged source is offered. Source/observation epochs distinguish provider incarnation from observer reattachment. The merged browser header's target generation is not a native source epoch, owner credential or freshness proof; never register/approve observation from a mount, caption or shared poll result alone.

Attach only for actual managed native Hand runs (built or dev) or the existing Hands session. Exclude Debug diagnostic background runs, Hand-off/WebXR-only/browser previews, arbitrary native URLs and unmanaged/offline hosts. Missing/old raw runtime support gives `runtime-unsupported` and Rebuild guidance, not fallback to the live channel or failure of ordinary input. Add a passive version/capability marker only with the working native path.

Use authenticated four-timestamp QPC-to-panel monotonic samples on the raw connection, with the existing 50-ms uncertainty ceiling, 250-ms capture-age allowance and future tolerance of uncertainty plus 50 ms. Retain original clocks unchanged; mapped time is eligibility metadata only. Recent receipt of an old capture is not freshness. An independent monotonic timer expires eligibility with no incoming frames. Valid empty callbacks refresh it; rejected/filtered observations and provider status/running flags do not. Backwards clocks/discontinuity retire the observation epoch; short staleness alone does not stop acquisition or manufacture empty data.

Descriptors include revision, opaque source/target identities, source and observation epochs, eligibility, last intact publication sequence, mapped capture age/uncertainty when known, and stable bounded reason codes: `no-running-source`, `hand-input-off`, `target-excluded`, `runtime-unsupported`, `waiting-for-data`, `clock-unavailable`, `stale-data`, `observation-overflow`, `transport-lost`, `source-retired`, `owner-retired`, `subscriber-overflow`. No credentials or raw poses enter status/logs. Stop, failed startup, exact child exit, replacement and panel shutdown fence input immediately; provider lease release still follows existing verified teardown, not observer closure.

### 4. Published read-only capability, no recorder integration yet

Publish `RawHandPublicationsV1` types, `RAW_HAND_PUBLICATIONS_VERSION = 1` and checked publication/event validation through `@xr-build/plugin-api`, backed by a reviewed control-panel public entry. Additive package minor and pinned runtime surface; `PLUGIN_API_VERSION` stays 1. No Node root import in browser code. Do not alter the embedded recorder's UI, request handlers or format/writer in this piece; preserve the disabled Record control with exactly its existing single-word tooltip and no unavailability sentence.

Proposed logical server interface:

- `sources()` returns the current revisioned descriptors without acquisition.
- `subscribeSources(listener)` sends the current snapshot and later bounded/coalesced state changes asynchronously; returns idempotent disposal. These are control state, not raw pose callbacks.
- `observe({sourceId, sourceEpoch, observationEpoch}, {signal})` returns a bound handle or a classified refusal, rechecking current freshness/eligibility and owner. No history is implied: result pins `startAfterSequence` atomically, and subsequent publications form the stream.
- `handle.read()` returns the next owned publication, diagnostic gap or terminal event; at most one pending read. `handle.close()` is idempotent. Return an explicit terminal once, then closed; clone bytes/decoded objects per handle so mutation cannot affect another consumer or the broker.

Publications include source owner/provider, target/session/source/observation epoch, dedicated sequence, original capture/publication clocks, native frame metadata, authoritative owned binary fields and validated convenience frame. Gaps identify known sequence range/rejection kind/joint/count with nullable original clock values for unsafe headers. Terminal events include stable reason, last accepted sequence, first missing sequence when known and whether drain completeness was verified. Every event repeats its identities so delayed reads cannot be mistaken for a replacement.

Change the extension host's capability factory to bind each capability to the resolved selected owner, integration home and activation AbortSignal, not a globally shared object. Allocate scope inside the existing cancellable activation boundary: pending activation timeout/disable/shutdown must retire a capability even when the factory ignores cancellation or returns late. Reuse its bounded cleanup and late-result fencing; do not add another activation/retry lifecycle. Disable/reload/shutdown aborts pending reads and retires handles/listeners within the host's five-second allowance. Preserve the existing extension busy/restart admission rather than adding a second activity gate; passive subscriptions do not themselves claim capture activity or keep idle restart busy forever.

No new browser polling or notification path is needed for this server-only capability. Any later plugin UI must use the merged `host.session` helpers and generation-owned mounts; those helpers and header generations do not establish native eligibility. Subscriptions are not capture leases or playback adoption and may not claim Recording. Piece 3 arbitrates capture/playback and writes v2. Capability discovery can exist with zero eligible sources, but the capability is advertised only in outcome 3 after both producers, broker and focused tests work.

The playback reference is PR 179's SHARED CONTRACT revision 2, C1–C9, in `openspec/changes/hand-recorder-playback-hands/design.md` at commit `35b03093f5d868ca6ed8a72c29632570f2a35b98`. C2/C5 require intact original frames, publication order, clocks and source/session epochs, which this tap supplies without importing replay timelines or consumer identity into acquisition. C7's activation/contact re-arm rule and C9's shared conformance bundle/harness remain piece 4's responsibility, consumed later by piece 5; this plan neither copies nor implements them. Tap validators own raw publication envelopes/native evidence only; recorded-source admission schemas and portable playback validators remain owned once by that shared playback contract, not redefined here.

### 5. Outcome-sized implementation and verification

Each outcome lands with its focused tests; the capability is intentionally absent until the last outcome. Proposed new test filenames are implementation targets, not existing passing checks.

| Outcome | Delivered result | Focused oracle / commands |
| --- | --- | --- |
| 1 | Shared before-drop collector/transport integrated into both producers | New CEF-free `raw-publication-tests` target under `native/provider-session`, run only that target/executable; exact bytes after buffer reuse, 0/1/2/255 hands, native optional/reserved fields, signed zero, equal capture/order, bad headers/one bad hand gaps, forced contention/full ring/terminal latch, and both producer adapter seams |
| 2 | Authenticated panel broker, identity fences and freshness | New `packages/control-panel/test/raw-hand-publications.test.ts` and `raw-hand-transport.test.ts`; fake clock/producer plus isolated native fixture. Bad auth/origin/old epoch, paused/non-ACKing live receiver versus intact tap, 250-ms boundary/old capture/future/uncertainty, zero frames, process death/stop/drain, bounded memory and unchanged acquisition ownership. Extend focused host/session fixtures for Debug/Hand-off/unmanaged/old-runtime refusal. |
| 3 | Owner-scoped public capability and documentation | New `packages/plugin-api/test/raw-hand-publications.test.ts`, existing `surface.test.ts`, `browser.test.ts` and focused `packages/control-panel/test/panel-extensions.test.ts`; clone isolation, source snapshots/atomic watermark, slow subscriber overflow, disable/shutdown and pending-activation settlement, no acquisition calls, existing busy/restart protection, header-generation non-authority, API pins and no premature advertisement. |

Run Node tests via `node --test` with only the named files. Build the new CEF-free native target and test worker/fixture targets only, under isolated task output. Also compile the affected managed host target if its declared native prerequisites are available; otherwise report that build as unverified, never infer success from source checks. Use the existing explicit test-built ABI DLL/Synthetic fixtures and isolated acquisition namespace, never physical tracker startup or the normal user's slot. Targeted type/import/literal checks apply to changed surfaces; no full local suite. Keep scratch/results outside project sources and leave the other worker's panel/storage alone.

## Risks / Trade-offs

- [Any copy adds CPU work] → fixed maximum validation/copy, preallocation, immediate loss on contention/capacity, measured fixture timing; no promise of zero CPU cost or arbitrary-rate losslessness.
- [Transport implementation accidentally coalesces] → distinct ordered path and burst tests in both real producer adapters; do not extend the live newest map as an observation queue.
- [Raw and sanitized observations confused] → whole-publication raw rejection gap, binary authority, separate live policy and no fake empty detections.
- [Lifecycle terminal lost behind data] → independent terminal latch and accepted-prefix/unknown-tail distinction, including process crash and full queue.
- [Freshness mapped from receipt rather than capture] → checked QPC mapping and independent expiry tests; original timestamps never rewritten.
- [Parallel contracts move] → consume merged piece-1 extension lifecycle and cite PR 179 revision 2 C1–C9 at its pinned commit without duplicating playback types/authority; changes to this published contract need explicit coordination.

## Migration Plan

No file, settings, provider or replay migration. A rebuilt native runtime advertises the new optional path; older runtimes remain usable for normal acquisition but unavailable to the tap. Rollback removes optional observation, leaves acquisition and library bytes unchanged, and settles handles as unsupported/retired. Native string literals remain neutral app names. Update only the relevant public extension/Hands/provider-session docs to distinguish pre-drop publications from retained delivered-frame recording; API availability alone does not enable Record.

PR targets main and depends on PR 177 merging first; that dependency is satisfied by main commit `d1537c1dfdc988e90e4257f268271af42cd1024d`. Origin/main was merged without rewriting, resolving inherited squash-history conflicts to the merged piece-1 tree before restoring this plan. No piece-1 implementation changes or edits to PR 179's branch are included. No other panel/server use is part of this plan. Implementation was approved for these three native/core outcomes.

## Real-device acceptance still required

The person has exactly one working hand tracker; real-device acceptance targets **that provider only**, not any other provider. Its identity stays in the private task handoff rather than the public plan. With explicit person consent and a rebuilt runtime, start it separately in Hands and a managed Hand app; compare actual publication counts/clocks/IDs/optional signals, real zero-hand detections and sustained rates. Check raw observation during renderer Pause, detach/reattach, observer overflow, provider stall and target Stop while the existing device lease remains exclusive. Confirm no Debug/Hand-off/unmanaged eligibility, no calibration/data-path changes, and actual physical release/reacquisition through the existing teardown. Fixture tests cannot certify device clock distributions, driver callback concurrency/lifetime promises, physical gesture quality, camera release, or hardware overhead. Do not publish private motion; no physical-device result is claimed by this software-only delivery.

There is **no pre-existing real recording**. The first real recordings must be produced from this same sole working provider by the recorder's capture piece once capture works. Later playback hardware acceptance uses one of those captured clips, not an assumed existing recording or another provider. Until that clip exists, playback testing stays on synthetic fixtures; this raw-tap piece does not implement capture or playback.
