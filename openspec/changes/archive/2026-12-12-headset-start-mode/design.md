# Design

**Coordination contract: `headset.startMode: 'immersive' | 'framed'`; absent means `immersive`.** Named preset: `config/run/presets.json` → `presets[].headset.startMode`. Custom: `app.json` → `headset.startMode`. Custom package request: `run.headset.startMode`. Portable target metadata: `project.headsetStartMode`, resolved and frozen once. No new application-level XR object.

## Context

At the planning base, `RunPresetValues` has desktop fields only, and the panel skips run-preset application for WebXR packages. PR #182's worker adds `RunPresetValues.headset`, validates Headset input values and exports `withRunPresetValues()`; the panel then applies selected Headset presets before resolving the build. Its UI derives Custom from the manifest's `headset` object and uses the same values for Run and Build summaries. This contract is not yet on main.

The current `mobile-build.mjs` chooses a complete project generator from `o.embed`: a local WebView when true, a generic browser launcher when false. Its existing toolchain does not provide the mode-capable immersive helper. The local page already requests entry, but neither a fullscreen activity nor a URL parameter creates WebXR support. The completed shell investigation is accepted as evidence, not repeated against installed apps.

## Goals / Non-Goals

**Goals:** one selected run policy, one browser-shell implementation, independent content sourcing, all four combinations, actual APK manifest/routing checks, and honest separation of desktop proof from headset acceptance.

**Non-goals:** field/tag UI (owned by PR #182), an App Settings control, new run-on-device actions, signing/ownership changes, personal APK extraction, tracker activation, global tool discovery, arbitrary remote proxies, or certification of browser/device behavior from desktop tests.

## Decisions

### 1. Deliver the Custom path now and the compatible backend contract

The owner approved implementation without waiting for PR #182. Honor `headset.startMode` directly from the effective manifest for current main's Headset Custom builds; add the optional Headset preset backend shape and meaningful-only application so newer callers can forward it. Leave all field/tag UI to PR #182 and reconcile its compatible input-presets work when it lands. No second setting or preset-dependent inability to perform the capability check.

Extend the existing `HeadsetSettings` with optional `startMode`. Keep `HeadsetInputs` input-only; introduce a Headset run-settings type/accessor that combines those inputs with a resolved mode. Extend the new preset's `headset` type/parser with that mode, preserving all inputs, revision checks and atomic storage. Old records remain valid; invalid explicit values fail with field guidance. The UI owner must preserve the new scalar rather than reconstructing an input-only object.

Freeze mode from the same effective manifest produced by `withRunPresetValues()` that supplies the other Headset inputs. Add optional `headsetStartMode` to resolve/staging and target project types, normalized before target execution. Older plugin and setup callers remain structurally compatible. Do not overload input declarations, desktop `flat`/fullscreen, or the unrelated controller mapping.

With all four combinations supported, absent = Immersive does not newly refuse default Embedded builds. Existing APKs are unchanged; rebuilding an unset app intentionally adopts the new immersive default. Do not add a legacy Embedded-dependent default or silently modify saved presets.

### 2. Use a common browser shell with independent content adapters

Proposed structure under the headset packager:

- Content resolver: Embedded selects bundled inventory; unchecked selects the existing canonical published HTTPS URL and requires publication.
- Generated content runtime: bundled content starts an app-owned loopback asset service and returns its ready URL; online content returns its frozen URL without starting a server.
- Common generated launcher: receives that content URL, applies `startMode`, then invokes the reviewed mode-capable browser helper. Mode controls the immersive category/application-mode metadata and immersive browser route, or windowed mode and ordinary browser route.
- `mobile-build.mjs`: compose those descriptors, generate one project, embed the existing verified source/app inventories as appropriate, compile and pass through the existing alignment/signing/verification path unchanged.

| Embedded | Start in | Content | Shell |
| --- | --- | --- | --- |
| on | Immersive | inventoried APK assets via loopback | immersive browser activity |
| on | Framed | same assets and loopback source | windowed browser activity |
| off | Immersive | canonical published HTTPS route | immersive browser activity |
| off | Framed | same published route | windowed browser activity |

The adapter starts the helper activity with the standard NEW_TASK flag required by the pinned helper's lifecycle contract; this prevents its child-activity restart path and is not an XR-enabling flag. Framed preserves windowed presentation, not an obligation to retain the old WebView implementation. Changing Embedded must not change mode classification; changing mode must not change content membership. Preserve source-export inclusion in every combination and all existing integrity/version protections.

Use an authored common project generator against the public mode-capable helper contract rather than inventing browser flags. Public generator release 1.24.1 is the reference for that contract, not an installed dependency: the existing 1.27.0 SDK/build-tools wrapper remains, while helper 2.5.0 is separately pinned. Provision the helper and its transitive dependencies only through the explicit setup path, with immutable inventory/provenance, license consent and offline cache preparation. The helper is an externally licensed binary, not permissively vendored source: do not copy it or extracted implementation into core. Existing generic toolchains need an explicit capability update, never an ambient fallback. Keep all concrete browser identifiers inside the integration.

### 3. Bundled content uses real loopback transport, not an asset-loader URL

A WebView asset-loader origin is intercepted only inside that WebView. Passing its synthetic HTTPS URL to an external browser does not transfer the interceptor. A content provider or `file:` URL likewise does not establish a supported WebXR origin and module/subresource behavior.

The bundled adapter binds a device-local `127.0.0.1` listener and selects an available port plus an unpredictable per-launch `app-<nonce>.localhost` hostname and path namespace. A port alone can be reused by another app and is not an adequate browser-origin identity. The fresh hostname avoids accidental browser storage/permission reuse; it is not native authentication and does not promise persistent browser state across launches. Only `assets/app/` from the exact packaged inventory is served. It must start before browser navigation and never expose `assets/source/`, arbitrary files, administrative methods or non-loopback interfaces. Restrict HTTP to bounded GET/HEAD requests with exact Host/path checks, decode once and reject traversal/ambiguous encodings, set correct MIME for modules/WASM/models and bounded content lengths/range responses as needed, and return local errors for missing assets rather than falling through to a network copy. Do not install a certificate or weaken browser security flags.

A foreground service, started while the launcher is visible, owns server lifetime while the browser is foreground. Use the documented service type and permissions for a local-content session, a visible notification with Stop, explicit cleanup on app stop/task removal, and a bounded idle lease. Do not shut down merely on the launch activity's pause. Add lifecycle tests for readiness, foreground handoff, resume, launch replacement, shutdown and failure. If target policy or distribution rules disallow this service use, surface that as a capability issue for plan revision; do not disguise it as media playback or exempt-system service.

Loopback HTTP is a potentially trustworthy origin under the secure-context model, and browser documentation explicitly describes opening localhost development routes. This is a feasibility basis, not proof that the installed immersive activity accepts local HTTP or grants PWA user activation. Ordinary HTTPS Digital Asset Links verification does not automatically apply to this loopback origin. No certificate bypass, hosted bootstrap page, cached-first-launch assumption or silent custom-tab fallback may be used to hide a failure.

### 4. Runtime policy is launch-owned, not baked into a shared published page

A selected run preset may differ between two APKs pointing at the same publication. Generate `?app-xr=enter` for Immersive and an explicit `?app-xr=framed` policy for Framed; preserve the canonical publication identity separately and do not save query parameters into it. Pass the same policy for the local asset URL. The runtime's validated packaged-launch query is authoritative over source `xr.autoEnter`; it must guard both initial auto-entry and `sessiongranted`. An unmarked page retains its previous `autoEnter`/legacy-query behavior. Explicit Enter remains available in Framed.

Do not make a publication globally Framed merely because one build selected a Framed preset. The page needs the updated runtime once, so older published content must be rebuilt/republished before it can obey the new explicit Framed signal; document and check this prerequisite for online delivery rather than claiming an old page can be repaired by wrapper metadata. Add a bounded startup-policy capability marker to freshly staged publications and check the selected published page's capability before online packaging; a failed check requests republishing, without modifying Embedded or the preset. The marker is neutral inert metadata, not executable app inspection.

`App.detectXr()` is shared by ordinary browsers and headset pages whenever there is no native host and no icon render. Therefore Browser is not categorically unaffected: opening a generated marked URL intentionally follows its mode. Normal managed Browser previews and ordinary unmarked visits keep existing behavior. Native-host Desktop skips this entry path and remains unchanged. AR-first/VR-fallback session detection remains independent.

### 5. Scope and publication shape

Recommend one coherent PR with four independently tested backend outcomes: run contract, content adapter, common shell, runtime. This is a focused replacement of two generators, not a new native XR engine. Keep signing and ownership modules untouched and reuse their public operation boundary. If the feasibility check requires an embedded native XR engine instead, stop and propose a separately approved scope/split rather than expanding this change silently.

## Alternatives and evidence limits

1. **Make the existing local WebView immersive:** lowest code churn, but current code has only a standard WebView and public WebView/local-content documentation does not establish a headset immersive backend. Required proof would be supported immersive-vr exposure and a presenting session, not a VR category, Android fullscreen, focus flag or headtracking feature. No identified documented flag combination supplies that proof. Not recommended.
2. **Browser plus APK-local loopback source:** recommended, reuses the known capable browser rendering path and actual APK content. Needs the scoped server, lifecycle ownership, local cleartext policy, helper setup and a cold-launch check for browser trust/activation. Desktop can prove packaging, bytes, transport and intent generation, not headset acceptance.
3. **Browser plus asset-loader/content-provider URL:** an external browser cannot inherit the app's WebView interceptor; provider URI grants also do not establish secure WebXR/module semantics. Not a substitute for transport.
4. **Documented hosted PWA plus service-worker caching:** suitable for online/offline-after-download operation, but documentation starts from hosted HTTPS and does not guarantee a fresh APK's bundled content is used without network. Does not meet Embedded first-launch semantics by itself.
5. **Ship a separate native XR-capable browser engine:** potentially possible, but adds native rendering/compositor integration, runtime distribution and license scope far beyond this refactor. No validated drop-in implementation was identified. A future alternative if the recommended composition fails, not proof that bundled immersion is impossible.

## Validation

- Preset/manifest tests: valid modes, invalid types, absent defaults, old desktop/Headset records, overwrite/round-trip, selected preset versus Custom and older build requests; no UI edits.
- Content-source tests: exact asset bytes/inventory, loopback-only bind, request bounds, MIME, traversal/double-encoding/Host rejection, no source-tree exposure or network fallback, startup and cleanup. Exercise the generated server implementation, not just Java source-string assertions.
- Matrix APK tests: generate all four projects and compile/link their real manifests/resources into synthetic APKs with explicitly supplied AAPT2 and platform resources. Decode binary manifests plus referenced strings to assert categories, app modes, launch URLs, content-service declarations and payload membership. Include launch-contract tests against the actual pinned helper and generated adapter. A full synthetic offline Gradle build must also compile the common Java launcher/service; mocked ZIP receipts alone are insufficient.
- Runtime tests: supported/denied sessions, Immersive initial request, Framed against source auto-entry and session-grant events, no duplicate requests, manual Enter, legacy/unmarked pages and native-host exclusion; publication-capability admission and same published route with different presets.
- Before implementation handoff: targeted tests for touched areas, `pnpm check:types`, `pnpm check:names`, strict pinned OpenSpec validation and delivery body checks. No full local suite and no device/tracker use.

### Exact owner-operated headset check: one build

Build a fresh synthetic diagnostic app once with **Embedded on** and a Headset preset **Start in: Immersive**; use a new test package ID, bundled self-contained scene/assets and the normal explicit signing flow. The owner installs it through their chosen approved installer. Before its very first launch, disable networking on the headset, then open its app-library icon once.

Expected: the bundled scene appears directly in full stereoscopic, head-tracked immersive presentation, not a movable flat app panel and without an in-page Enter click. An in-scene diagnostic must report the fresh `http://app-<nonce>.localhost:<port>/...` loopback launch URL, `isSecureContext === true`, immersive-vr support and an active presenting session, plus an asset marker unique to this build. Open the system menu and resume once: the same bundled scene and a subsequent asset load still work. Stop via the app's documented Stop action and confirm its content service ends.

A secure origin alone is not a pass. If this fails, record the exact content/URI/trust/activation/session/lifecycle diagnostic and revise the plan; do not certify all four combinations or fall back to refusal. The worker performs none of these device actions. The other three combinations receive artifact/protocol coverage; this one check targets the newly uncertain composition and does not constitute a complete hardware certification matrix.

## Risks / Trade-offs

- [Loopback trust or immersive activation may be rejected by the installed browser] → Early synthetic capability APK and the owner check above; no claim that separate documentation proves the composition.
- [Service lifetime/background policy differs on the headset] → Explicit lifecycle design and resume check; no hidden permanent daemon or activity-pause shutdown.
- [External helper has separate license and toolchain needs] → Explicit consent/provisioning and pin checks; no automatic dependency download during Build or permissive-vendoring claim.
- [Published runtime may predate Framed handling] → Neutral capability marker and republish guidance before online Build; no global per-publication preset or false runtime consistency.
- [Preset UI/schema work is in flight] → Honor Custom manifest values now and expose the compatible backend contract; leave field/tag UI to its owner.

## Migration Plan

Honor Custom manifest settings on current main now and add the compatible optional preset backend contract. Add the common layers with backward-readable records; no automatic settings rewrites, signing-key changes or edits to old APKs. Explicit setup prepares the mode-capable helper/cache. Rebuild/republish older web content once for the startup capability. Validate the synthetic local immersive route before claiming headset compatibility. Rollback uses previous source/artifacts without deleting existing user presets, identities or packages.

## References

- [Browser-backed immersive startup and activation](https://developers.meta.com/vr/documentation/web/pwa-webxr/): installed-app launch can supply the gesture; an ordinary browser visit cannot assume it.
- [Published packaging contract](https://developers.meta.com/vr/documentation/web/pwa-packaging/): generator 1.24.1, explicit app mode, hosted HTTPS prerequisites; not a certification of APK-local HTTP.
- [Public mode-aware generator](https://github.com/meta-quest/bubblewrap/tree/7133ca61b5aa5c746405de36e8590dde19ea70d3): manifest/launcher templates, mode resources and helper dependency.
- [Browser local-development transport](https://developers.meta.com/vr/documentation/web/browser-remote-debugging/): localhost navigation is supported in the browser development workflow; it does not establish immersive activation.
- [Local-content loader scope](https://developer.android.com/develop/ui/views/layout/webapps/load-local-content): interception is attached to the application's WebView; file/data origins are not substitutes.
- [Secure-context loopback rules](https://www.w3.org/TR/secure-contexts/#is-origin-trustworthy) and [explanation](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Secure_Contexts): loopback is potentially trustworthy; secure origin is necessary, not sufficient, for XR presentation.
- [Browser-backed tabs](https://developer.android.com/develop/ui/views/layout/webapps/overview-of-android-custom-tabs) and [foreground-service types](https://developer.android.com/develop/background-work/services/fgs/service-types#special-use): browser-engine separation and explicit content-service lifetime requirements.
