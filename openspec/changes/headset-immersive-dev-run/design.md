## Context

The shell broadcast is an immersive launch request, not an acknowledgment. A successful broadcast and `pidof` can match an already running browser, even when the new document never entered XR. The fallback launches a regular window. The page's URL requests entry but does not confer browser activation. The runtime logs rejection only to the page console and registers its grant listener after async feature detection. The platform's own test documentation says a first launch may request permission and directs the tester to relaunch after allowing it. A missed grant, rejected request, or accepted session with no app frames are distinct; the reported device attempt has no traces to distinguish them. Do not treat any as a confirmed device diagnosis.

## Goals / Non-Goals

- Once the developer connection and immersive runtime are ready, pressing Run starts the selected local app in an immersive session without a browser window, an Allow or Enter click, Publish, or an app package build. Stop and a full dev reload remain managed.
- Keep the app's input snapshot and loopback origin. Do not change global browser flags, simulate input into a system consent dialog, change a trust store, use a tunnel, or publish source.
- Keep the published-only package path independent: no changes to its origin, launcher, settings, signing, or distribution.

## Decisions

### Use the installed runtime's native immersive launch

A regular browser page needs activation; even the platform's special development intent can prompt on first use and does not provide a presentation receipt. A trusted web package can launch directly, but requires a signed package and an HTTPS origin with asset links. A prior local-origin package experiment did not establish a working path. Plain Android WebView does not supply the required headset runtime. A new native OpenXR renderer would not run existing JavaScript/WebXR apps without an engine and would duplicate their input and rendering work.

Use the existing public, signed immersive-capable runtime's native activity and launch-only WebXR startup options. Its release supports a loopback URL and a caller-supplied entry element in its private kiosk session. Invoke the explicit activity with the current runner URL and a fixed entry selector, not a browser URL handler. The immersive option already creates a private kiosk session; do not launch a second browsing session. No project-provided component, selector, or shell fragment. Admit only the exact loopback URL the panel just created. Use the supported native control for the runtime's informational intro if needed; leave terms, device safeguards and site permissions intact.

Put concrete release identity and launch details in the existing Headset integration; keep the panel/runtime contract neutral and respect the repository's public-integration rules. Use the pinned upstream Quest build, verify its published integrity before install, and do not vendor or ship it in app output. Missing runtime gets a Headset prerequisite through the existing Install/progress UI, separate from Build. Download and sideload only on its explicit setup action for one authorized device; never update, overwrite or uninstall another installed variant. Allow the upstream first-run terms and privacy screen to be completed during setup, not as part of ordinary Run. Expect one-time setup on each new headset. No repeated setup, prompts or project-specific package after that. No original signing material is needed.

### Make readiness about the app, not the process

Use a neutral managed-entry marker in the app runtime, independent of whether the app exposes its normal Enter button. Install it after XR detection; invoke the renderer's existing session entry handler. The managed flow must not race a page-load `requestSession`; ordinary browser visits and production-launch `app-xr=enter` keep their existing entry behavior. Keep the document from drawing a 2D app before entry. If a last build lacks the required runtime contract, diagnose that rather than claiming success or falling back to a flat page.

Bind startup feedback to the exact admitted loopback origin and a fresh run/launch generation. Reuse managed-preview lifetime; allow only the narrow status report (no generic loopback write permissions and no input or control channel). Distinguish page seen, request failure, renderer failure and first immersive draw. Send readiness only after the installed session supplies a usable XR frame and the app's draw returns; presence of a process, intent, session or flat draw alone does not count. Keep URL receipts out of logs. On rejection or bounded timeout, surface the reason through the existing run status/log, and close the owned activity, stop the dev server and remove the owned routes. Apply the same cleanup to cancellation and disconnect. Delayed or duplicate reports must not revive another run.

In-place live updates keep the session. A full reload starts a fresh generation and re-enters through the same immersive path. Use the dev server's full-reload signal, not generic output that happens to say reload. Coalesce pending relaunches and fence them against Stop. No relaunch for an in-place update or after Stop.

## Verification

- Use the existing panel API/runner fixture and recorded-shaped Android command output to cover explicit activity launch, exact dev URL and settings, owned ports and no flat fallback. Assert the panel remains starting on a successful Android launch until the current document reports a draw. Negative cases: bad/missing/stale receipt, frame never drawn, rejected platform launch and Stop during startup or reload.
- Exercise the actual runtime entry element, session installation and first-frame report from a served app in the project's browser fixture. Exercise a real in-place update and full-reload event through the runner/dev transport. Keep the failed-versus-passing assertion independent of the launch implementation. CI runs reached tests first; follow the repository's negative check and repeat policy without a full local run.
- Verify PC capture uses Dev server on both transports, prepares wireless while the cable is still available, and records the panel's launch/frame/reload milestones. Use a disposable working sample for a source edit; do not edit the person's project, touch a headset, or sign anything in CI.
- Physical proof is a separate post-merge check: cable, Wi-Fi, visible XR scene, no flat window or consent click after initial setup, an edit and full reload, then Stop. A passing desktop/browser fixture is not proof of device compositor behavior. The prior flat window and permission prompt can only be photographed on the headset; do not substitute a mock for a physical before/after.

## Risks / Trade-offs

- A new headset needs one-time runtime installation and upstream onboarding. It is not a zero-setup path. Runtime changes, device permissions and room setup still follow the headset and need hardware proof.
- A managed local launch uses a different engine from the production package. Keep production validation separate. If the supported runtime cannot reliably open this local flow on hardware, do not restore the browser fallback or label the attempt immersive.

## Migration Plan

No settings migration and no automatic headset install. Existing published packages continue to work. A revert leaves the installed development runtime alone and does not touch any user's browser data or package identities.
