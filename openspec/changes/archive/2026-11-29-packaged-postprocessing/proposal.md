# Proposal

## Why

Packages are skeleton-only by rule: the hand-mesh runtime lives in a user-home folder bound to the author's machine and is driven by the panel, not the host. A delivered app that relies on post-processing therefore looks different from the panel run.

## What Changes

- A selected post-processing layer contributes its runtime (engine or Python environment, models, GPU kernels) through a payload manifest, frozen with its settings in the package.
- The mesh supervisor becomes a host-side component that the packaged host starts and stops with the app, using package-relative paths only.
- The rule that keeps offline packages skeleton-only is replaced; browser previews, published web builds and unmanaged launches stay excluded.
- Hands shows packages as supported in its context notice.

## Capabilities

### New Capabilities

- None.

### Modified Capabilities

- `hand-postprocessing`: offline packages may include the selected layer.
- `hands-module`: the context notice lists packages as supported.

## Impact

`packages/control-panel/src/hand-mesh-*.ts`, the mesh supervisor in `native/host`, payload manifests of hand-mesh plugins, `docs/hand-mesh-plugins.md`.
