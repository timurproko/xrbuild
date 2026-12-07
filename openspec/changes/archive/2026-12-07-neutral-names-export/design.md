## Context

`neutral-runtime-names` (#130) renamed the host to `app-host.exe` and core plugins to `app_*`, but kept a reviewed set
of exact legacy names in the host and let `xrb_*` plugin DLLs pass Build with a warning "until a follow-up removes the
fallback". The source profile never had those exceptions, so a native export always fails (scout report
`export-vs-build-analysis`). The person confirmed nothing older needs to keep working.

## Goals / Non-Goals

**Goals:** nothing that Export or Build ships contains the build tool's name; Build and Export apply the same marker
rule to shipped files; one naming convention (`app_`) with no fallback.

**Non-Goals:** renaming author-side workspace contracts that never ship (`xrb-plugin.json`, `xrb-delivery.json`,
`xrb-runtime.json`, `XRB_CORE` and other build-time variables, CSS class names of the panel UI); development-only
tracker code paths compiled out of the portable provider (`ProgramData\XRBuild\rig.json`, `XRB_INTERACTION_AREA`).
Those are separate work if wanted.

## Decisions

- **Delete, do not gate.** The host code paths, the SDK legacy test plugin, the source-export `xrb` style test and
  the scan exceptions are removed rather than disabled. Alternative (a source-profile exception list) was rejected
  because it reverses the documented "no source branding exception" rule.
- **Strict scan everywhere for shipped files.** `markerText`/`markerName` collapse into the strict test. The app-file
  warning window is unaffected (already closed by its own requirement).
- **Host rebuild forced** by bumping the host runtime version, as #130 did; an old runtime asks for Rebuild.
- **Receipt rename** `.xrb-hand-mesh-runtime.json` -> `.app-hand-mesh-runtime.json` because the mano engine compiles
  the name into a shipped binary. Installed runtimes must be prepared again; no migration (confirmed).
- **Private repository audit result** (`plugins/*`, shipped files only): tracker (`xrb_input_tracker` target/module,
  `xrb_plugin_query`, `xrb_input_create`, payload declarations), display-stereo (`xrb_display_stereo`,
  `xrb_display_create`, `XRB_DISPLAY_RUNTIME_DLL` string), platform-station (`xrb_platform_station`,
  `xrb_platform_create`, packager references), mano-hand-mesh (receipt name in `service/runtime.cpp`),
  soma-hand-mesh (receipt name in payload staging). All become `app_` / neutral names.

## Risks / Trade-offs

- Old packages, pre-neutral SDK apps and `xrb_*` plugins stop working -> accepted by the person.
- The paired PRs must merge together; merged alone, core cannot load the private plugins -> stated in both PRs.
- Real hardware/native proof needs a local host and tracker build; anything not run is reported as not verified.
