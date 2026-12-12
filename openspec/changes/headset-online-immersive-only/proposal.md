# Proposal

**Approved plan, implementation on hold: wait for the coordinator's release after PR #182 (verified panel UX) and PR #191 (shared Run declarations) are on main, then merge main first. A fresh agent will implement; no external task folder is required.**

First command from the existing task checkout:

```bash
cd C:/Users/tprokopiev/.treehouse/xrbuild-cbafe8/11/xrbuild && delivery update && git status --short --branch && git fetch origin main
```

Read design.md **Start here** for dependency/ancestor checks, the subsequent main merge, the person's exact decisions, named code seams, device evidence, checkpoints/tests, CI gates and protected behavior. Task groups match the PR's three outcomes.

## Why

Headset apps need immersive XR and hand input; the local framed shell does not provide them. Keep the working published-page launcher and remove the misleading Embedded choice instead of adding another launch mode.

## What Changes

- **BREAKING:** Headset packages are always Online and Immersive. Remove Headset Embedded UI, persistence/projection and packager inputs, local WebView implementation and its setup/cache requirements; ignore old stored values without errors or writes on read.
- Require a current published HTTPS app before Headset Build, with short existing-style guidance linking to Publish for missing or outdated publication.
- Retain declared Headset Run fields, presets and LEFT/RIGHT mapping tabs: Input Hands/Controllers, Controller models Off/Realistic/Simple ray and Hand ray, with existing defaults, conditions, Custom/reset/chips and rollback. PR #182 supplies the verified panel behavior; PR #191 supplies the shared browser/server declaration, bindings and preset projection. Keep those effective settings in the actual published page consumed by the package; add no Run option.
- Keep the existing Online launcher, signing, source inventory and signed-APK verification.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-targets`: exclude Headset from selectable Embed, require current publication and fixed immersive online launch, and preserve declared Run settings through that delivery.

## Impact

Panel package admission/status and publication snapshot bookkeeping; shared packager metadata/input types; public Headset packager, tool setup, focused tests and documentation. No Desktop/Browser/Station behavior changes, recorder work or publishing-workflow redesign.

The existing generated Online HTTPS launcher, own-task browser-helper activity and XR-entry request stay unchanged. Closed PR #190's local-content/start-mode experiment did not prove immersive Embedded operation; its device findings and rejected alternatives are recorded in design.md, not required as external input. The final person-only acceptance uses one normal UI Kit app, published and built, opening straight into XR with hands.
