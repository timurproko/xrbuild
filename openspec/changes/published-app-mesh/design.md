# Design

## Context

See proposal.md for motivation. Baseline is main `3bd63c2e146463ddaa25accd9fa2be9e057e591d`, including responsive packaged launch. The main copy of `docs/delivery-prerequisites.md`, the three archived package/lifecycle designs and the read-only C2 handoff were inspected.

Observed boundaries:

- `package-embed.ts` resolves the selected publisher's current canonical HTTPS address but returns only Embed and launchUrl. Its publication already has a stable id; target/package titles are not that identity.
- `package-staging.ts` copies launchUrl into staged `config.json` for online builds. That inventoried config and its deeply frozen metadata already survive Desktop and final artifact reconciliation.
- `main.cpp` starts packaged mesh only below `https://app.local/`. It puts the returned token-bearing descriptor into browser extra_info.
- `host_info.cpp` injects that static extra_info in each new main-frame context, including a later foreign navigation. URL-only startup gating is not document admission or revocation.
- `packaged_mesh.cpp` admits only the local Origin. HTTP Origin cannot distinguish another app path or a same-origin child. Simply adding a remote origin to CORS cannot meet the brief.
- `cef_client.h` already has frame-bound shell IPC in both directions' infrastructure and page registration. Its HostApp currently adds global local-network feature exemptions for the older host WebSocket channel. Passing a fetch under those exemptions would not establish real published-page transport policy.
- `HandMeshClient` owns bounded asynchronous fetch-based transport, two-second initial negotiation and one-second frame requests, pose epochs, state negotiation and retained geometry. Preserve those limits and decoding rather than inventing a second mesh policy.

## Goals / Non-Goals

**Goals:** exact selected-app trust, fresh document/consumer capabilities, immediate revocation, actual CEF security-policy evidence, local hand-module execution for either content mode, neutral visible diagnostics and unchanged skeleton behavior.

**Non-goals:** publication source authentication beyond the selected trusted HTTPS app, hostile code sandboxing within that app, provider ABI/algorithm changes, public browser mesh access, native prerequisite rewrites, private integration migration or release hardware certification. Remote updates at the same admitted address remain allowed; do not pin web content bytes or a release version. No change to CPU-only packaging, correction omission, first-run consent or runtime inventory validation.

## Decisions

### 1. Freeze a publication identity, not an origin allowlist

Extend the selected publication snapshot in `package-embed.ts` and its Panel call site to retain stable publisher/app identity. Build a small versioned admission record in the resolver, e.g. `handMeshAdmission: {version: 1, mode: 'published', appId, url, origin, route}`. App identity is the selected publication identity, qualified by publisher identity, never an author path, mutable title or identity asserted by the web page. The exact field encoding is internal; its version, consistency and bounds are validated independently in JS and native code.

Canonicalize once using the existing HTTPS publisher contract. Require nonempty bounded identities, credential-free HTTPS, a valid host/port, bounded URL and an unambiguous canonical route. Normalize scheme/host/default port through the URL parser, but do not grant aliases, route prefixes or wildcards. The document route is exact pathname plus search plus fragment, including trailing slash: hash- and query-routed other apps cannot inherit admission. Reject unsafe separators, controls, malformed escaping and ambiguous encoded traversal instead of guessing equivalence. Native parsing must agree with the serialized canonical URL; a JS/native disagreement disables mesh, not broadens admission.

Freeze admission with provider/profile/mesh settings at resolution, not by reading a publisher or preset again in the target. Staging writes matching canonical `config.url` and admission together; metadata and config bytes agree, and final artifact reconciliation covers them. Emit no ephemeral data. Require this record for new published mesh builds; old online configs without it remain runnable skeleton-only, not implicitly admitted by origin. Embedded and no-Hand builds need no new record. A lower-level caller building online mesh must provide the same validated publication snapshot rather than fabricate an origin-only policy.

Rejected: deriving identity from page content or a target title, accepting any URL under an origin, or patching config after its hashes were checked.

### 2. Browser-authoritative document admission and retirement

Add a small CEF-independent admission state machine and a CEF adapter, rather than enlarging prerequisite files. Eligibility requires a verified package Hand/mesh descriptor, matching launch metadata, the owning browser instance and its actual main frame, a live document context and the exact frozen URL. CLI URL overrides cannot grant mesh to another address. Icon rendering, normal browser visits, panel descriptors and local embedded startup keep their separate existing ownership paths.

Use a browser-owned navigation/document generation and a fresh renderer-context nonce. The renderer requests admission over existing CEF process-message infrastructure; the browser checks the actual sender, current committed URL/frame, generation and context challenge, not just strings supplied by JS. A one-use grant is returned only to that context after authoritative admission. Do not copy packaged mesh secrets into static browser extra_info or expose them through either global host alias to unadmitted pages. The V8 handler keeps capability state private and checks the current invocation context is the admitted top frame; borrowing its function from a same-origin child must fail.

Invalidate before main-frame navigation starts and on redirects, address/route changes, context release, renderer termination, browser close and host shutdown. Both dispatch and asynchronous reply delivery recheck the same active generation and actual URL. Same-document history/hash changes revoke too; returning to the route cannot resurrect an old context grant. An exact-address reload gets a fresh context/nonce and handshake, never the old token. Initial redirects to any address other than the exact selected address remain skeleton-only, including benign-looking same-origin route redirects.

Revocation clears geometry/queues and retires transport eligibility immediately. Stop/drain mesh-owned work asynchronously under the existing verified cleanup fences; no CEF UI callback waits on process creation, hashing, processor I/O or final drain. Re-admission must not overlap an undrained old generation. Do not start initial-consumer clocks while network loading awaits admission; after admission preserve their finite bounds. Prerequisite waiting and consent remain separate lifecycle eligibility, not permission to hand a foreign page a capability.

Rejected: only testing URL at host startup, relying on Origin/Referer, or keeping a per-host token valid through every top-frame navigation.

### 3. Native page transport is the published mesh security boundary

Use the existing CEF shell page-bridge pattern for a mesh-specific asynchronous transport. Published mesh gets no browser-reachable remote-origin HTTP gateway. Factor the packaged mesh's validated connect/frame request handling into a common bounded dispatcher so embedded HTTP and admitted IPC use the same negotiation, state, final-pose validation, processor and geometry fences. Do not change the provider wire format or duplicate inference policy.

A one-use admission credential attaches exactly one SDK consumer epoch; after attachment the native context-bound session handles requests. Bind host instance, browser/frame, document generation/nonce, exact route and consumer epoch to every request/reply, with monotonically checked request IDs and existing frame sequence/revision/settings generations. Replayed grants cannot connect again or replace an active consumer. Duplicate, foreign, retired or reordered request IDs cannot renew leases or receive a cached result. No credential appears in a URL, query, console, config, app output or published file. Even disclosure of an opaque token is insufficient without the owning native frame/context binding. Trusted selected-app code can deliberately act on its own behalf; this is not a sandbox against that app delegating work.

Expose a neutral optional asynchronous mesh transport capability through `__APP_HOST__`, not a raw fetch proxy, arbitrary URL loader or local filesystem API. Permit connect and final-pose frame operations only. The runtime adapter supplies the existing client with bounded responses, status and binary packets; no extra retries or timer extensions. Capability discovery/handshake is asynchronous and never gates skeleton startup. Missing/older SDK negotiation remains honest skeleton-only; an already compatible remotely updated app requires no mesh-specific source code.

Keep the current 16 KiB control and 2 MiB complete packet caps, two-hand/numeric/index/topology checks, one request in flight plus newest pending pose, finite request timeouts and cancellation. Dispatch blocking processing off the CEF render/UI thread, bound IPC queues and response storage, and deliver only into a still-live admitted context. Oversized/malformed traffic fails mesh only. The embedded local HTTP path keeps exact local-origin CORS and existing compatibility. Do not add a remote origin or wildcard CORS to it.

Why use IPC even if a loopback probe succeeds: HTTP cannot authoritatively identify a same-origin frame or route, and browser network policy may change. The existing native frame-bound bridge both enforces the required identity and avoids turning a network exemption into authority.

### 4. Real CEF policy and compatibility evidence

Build a disposable HTTPS test origin with an isolated, explicitly trusted test certificate and no certificate-error ignore switch. Use only fixture-owned trust/context; never change the user's trust store, global browser profile or security settings. Start actual fresh-built CEF against it, not Node fetch or only another Chromium. Record browser/runtime revision, effective relevant flags and direct HTTPS-to-loopback mixed-content/local-network outcomes, with the current global local-network exemption switches absent for this probe. Demonstrate authenticated page-bridge connect, Ready and decoded geometry in that same restrictive configuration.

The published mesh lane must never rely on the current legacy channel exemptions. Keep existing embedded/panel channel behavior outside scope; if the full restrictive host needs its existing skeleton channel carried over native IPC as well, add only the published document's bounded authenticated channel adapter using the existing wire decoder, not a browser-wide exemption or rewritten provider. Positive mesh evidence must include a rendering app with skeleton input, not a static page receiving a descriptor. This conditional integration is within the transport outcome, not permission to weaken policy. No direct loopback result is presumed at planning time.

Positive fixture: package/embed-off config, canonical HTTPS app, captured/synthetic final poses and local native fixture worker. Assert actual usable geometry/standard drawing and continuing skeleton/render cadence. Negative matrix: foreign origin; cross- and same-origin iframe including borrowed handler; popup/another browser; same-origin different path, prefix sibling, query and fragment; navigation/redirect chains including navigation during request; old context after same-address reload; wrong host/epoch and replayed grant/request; oversized/malformed data; unavailable mesh and old SDK. Read admission/dispatch counts without logging secrets; status alone is not proof of denial.

Regression matrix: local embedded package using the unchanged HTTP client, panel-managed mesh descriptors, no-Hand packages, None/off, missing/tampered mesh, independent Verifying/Preparing, cold slow spawn, consent wait/dismissal and bounded cleanup. Keep existing pinch/drag and other baseline assertions; report failures rather than disabling them. All new user-visible status, errors, prompts and bridge-facing text are neutral; package/output checks remain blocking.

### 5. Narrow concurrent-file integration

PR 119 was inspected at `2a7da173acf292c88e3c5fea6521361a5ac5ab0a` and is still open. Planned shared edits: `native/host/src/main.cpp` (admission owner startup), `cef_client.h` (navigation/IPC callbacks), `host_info.cpp` (context-bound bridge), `packaged_mesh.cpp` and `.h` (common dispatcher/session admission), and `native/host/CMakeLists.txt` only for new helper/test registration. Native packaged tests may need additive registration in `native/packaged-mesh-tests/main.cpp`; prefer new admission/transport test files and separate fixture helpers. Report actual shared edits at implementation handoff.

Do not change its prerequisite contract, dialog, lifecycle, runner or store files. Preserve its optional factory/API, eligibility/evidence ACK, AwaitingPrerequisite exemption and post-consent consumer origin. Browser admission and prerequisite eligibility are both required, neither bypasses the other. Preserve responsive launch's short-lock, generation, suspended-create and cleanup ownership rules. Resolve real overlapping hunks without dropping either behavior; no base merge just for provenance refresh.

## Risks / Trade-offs

- Exact routing intentionally refuses path/query/hash changes and redirects -> document this boundary; change the selected publication and rebuild instead of broadening to an origin.
- Asynchronous document creation/navigation races -> browser and V8 context checks on grants, requests and replies, immediate retirement and deterministic barrier tests.
- Same-origin JS can ordinarily access its parent -> private native capability plus current V8-context checks; test borrowed functions, not only missing iframe globals.
- Large geometry over IPC may cause latency/memory pressure -> existing packet caps, single-flight flow, off-thread work, bounded cancellation and actual CEF rendering/cadence evidence.
- Legacy global channel network exemptions can hide blocked policy -> test with exemptions absent and do not use them as mesh acceptance; scope any required channel adapter to the admitted published document.
- SDK/host rollout mismatch -> negotiated optional capability and skeleton-only fallback, no automatic package mutation or weakening of embedded authentication.
- Public fixtures cannot certify real tracker accuracy, private model rights or installation -> report exact fixture scope; no private assets or device starts are needed for this core security contract.

## Migration Plan

1. Publish this complete plan only and stop for approval.
2. Implement the four ordered outcomes in tasks.md, preserving existing configs and saved preset bytes; old published packages remain skeleton-only until rebuilt with admission metadata and a compatible SDK.
3. Run focused local package/runtime tests and a fresh native host/packaged-mesh build plus actual CEF admission/policy tests. Keep all scratch, captures and fixture trust material in the external crew task folder; never commit certificates, keys or proof output.
4. Exercise complete control-panel and desktop-package suites through an explicit existing CI workflow dispatch on the pushed implementation head, including the native lane. The brief's later rules and shared skill prohibit a full local suite: use targeted local tests and fresh native host tests, disclose this split, and report dispatch immediately without waiting for CI. Do not confuse skipped steps with passes.
5. Update README and delivery/mesh documentation to distinguish ordinary published web visits from admitted hosted content, network-dependent app content from local hands, exact-route identity and neutral skeleton-only recovery. Stop all disposable app/server instances before report and completion.

Rollback restores the earlier skeleton-only published path and matching runtime capability handling. It never removes packaged tracker/mesh bytes, edits presets, weakens gates or grants old tokens access.
