# Headset launch check fixture

This synthetic self-contained WebXR scene draws its launch origin, secure-context status, immersive-vr support,
actual XR frame/presenting status and a per-build bundled asset marker inside the immersive scene. It loads no remote
assets and uses no tracker. Its explicit Enter button is diagnostic only: clicking it is not a successful automatic
cold-launch check.

Materialize this source in a disposable user project and rename `pnpm-workspace.yaml.in` to `pnpm-workspace.yaml`
only in that copy. The descriptor stays inert in product source so it cannot create a nested embedded workspace.
Supply the current real app runtime as `runtime/` through the normal app-runtime copy producer, then install the
copy's two-package workspace with pinned pnpm 9 and hooks disabled.
Keep the generated exact lockfile with that user project. The local workspace runtime is genuine, not a stub used
to bypass source-export checks. `node build.mjs` creates the offline output and fresh marker. The main panel can
build Custom `headset.startMode` directly; no Run dropdown is required for this fixture.

Use a new test package ID and a deliberate task-only signing identity, not a production app's key. On the first
launch, with device networking disabled, select the installed app icon once. Expected: direct stereoscopic,
head-tracked immersion without a flat application panel or in-page Enter click; fresh `http://app-<nonce>.localhost:<port>` loopback origin, secure=true,
VR support=true, presenting=true, advancing XR frames and the bundled marker. Open the system menu, resume and
load more assets, then use the local-content notification's Stop action. Report origin/trust/activation/session or
service failures exactly; never substitute online content or a different start mode. Only the owner performs this
check. APK compilation and manifest readback are not device acceptance.
