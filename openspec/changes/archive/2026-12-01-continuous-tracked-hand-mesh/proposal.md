# Proposal

## Why

Hand surfaces still disappear briefly in both Hands and managed apps while their skeletons remain visible, despite the shared-retention change in PR #99. That change measured synthetic transport rather than the affected real processors, and the SDK still has several mesh-only invalidation gates that need branch-level measurement before a correction is chosen.

## What Changes

- Add opt-in, bounded SDK visibility diagnostics that distinguish capture, sampled-hand lifetime, processor supply, result acceptance, retained geometry and actual rendered visibility, without recording credentials or joint coordinates.
- Record the failing branches in the real Hands module and a managed app with each of the two installed mesh processors before changing retention behavior.
- Make the shared SDK retain the last validated surface throughout the sampled skeleton's visible lifetime, updating its placement from the current skeleton rather than requiring a new inference result each render.
- Separate result freshness, processor health and drawing evidence from retained visual lifetime; keep genuine hand loss, explicit disable, identity/session/configuration retirement and disposal as real fences.
- Add SDK regressions for both negotiated processor paths, intermittent and delayed replies, partial hand omissions, temporary weak support and transient exchange failures, plus loss and retirement controls.
- Update the conflicting age/residual/coasting requirements and documentation explicitly, rather than silently increasing thresholds or repeating PR #99.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-postprocessing`: tracked-hand visual continuity, independently reported fit freshness and branch-attributed visibility diagnostics.

## Impact

Primary implementation is in `packages/runtime/src/hand-mesh-client.ts`, mesh motion/visual helpers and `packages/runtime/src/index.ts`; `packages/sdk/src/` reexports that same implementation. Hands consumer wiring is in `packages/control-panel/ui/features/hands/hands-view.js`. Focused tests live in `packages/sdk/test/` and the existing panel construction tests. Supervisor status integration is in scope only if measured state acknowledgements incorrectly invalidate retained drawing.

No provider-specific engine branch, camera acquisition change, gesture change, model installation or private source export is proposed. Device-backed logs and exact provider identities stay in the private task handoff; public artifacts describe processor paths generically. The plan was approved before instrumentation; measured results are recorded in implementation-evidence.md.
