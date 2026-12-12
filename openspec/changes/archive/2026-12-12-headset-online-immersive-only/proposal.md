# Proposal

**Approved plan, being implemented on top of main with PR #182 (verified panel UX) and PR #191 (shared Run declarations) merged.**

First command from the existing task checkout:

```bash
cd C:/Users/tprokopiev/.treehouse/xrbuild-cbafe8/11/xrbuild && delivery update && git status --short --branch && git fetch origin main
```

Read design.md **Start here** for dependency/ancestor checks, the subsequent main merge, the person's exact decisions, named code seams, device evidence, checkpoints/tests, CI gates and protected behavior. Task groups match the PR's two outcomes; checkpoint 3 (Run presets and mappings reaching the published page) follows in a separate pull request, as design.md “What this PR delivered / what remains” describes.

## Why

Headset apps need immersive XR and hand input; the local framed shell does not provide them. Keep the working published-page launcher and remove the misleading Embedded choice instead of adding another launch mode.

## What Changes

- **BREAKING:** Headset packages are always Online and Immersive. Remove Headset Embedded UI, persistence/projection and packager inputs, local WebView implementation and its setup/cache requirements; ignore old stored values without errors or writes on read.
- Require a live published HTTPS app before Headset Build, with one short existing-style line linking to Publish when it is not published. A planned “changed since publishing” freshness check was dropped after review (blocking defects; an Online package opens whatever is live); a staleness warning is deferred to the later publishing workflow.
- Retain declared Headset Run fields, presets and LEFT/RIGHT mapping tabs unchanged; add no Run option. Carrying the selected Headset preset and mappings into the actual published page follows separately.
- Keep the existing Online launcher, signing, source inventory and signed-APK verification.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-targets`: exclude Headset from selectable Embed, and require a live publication and fixed immersive online launch.

## Impact

Panel package admission and the Build tab guard; shared packager metadata/input types; public Headset packager, tool setup, focused tests and documentation. No Desktop/Browser/Station behavior changes, recorder work or publishing-workflow redesign.

The existing generated Online HTTPS launcher, own-task browser-helper activity and XR-entry request stay unchanged. Closed PR #190's local-content/start-mode experiment did not prove immersive Embedded operation; its device findings and rejected alternatives are recorded in design.md, not required as external input. The final person-only acceptance uses one normal UI Kit app, published and built, opening straight into XR with hands.
