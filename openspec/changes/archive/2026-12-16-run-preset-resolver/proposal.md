# Proposal

## Why

Run and Browser preview primarily consume the app's applied settings, while Build, Export and Headset Publish can also re-read a named Run record. They need a common way to distinguish what was saved from what each operation will actually use before presets can carry more settings or select a platform.

## What Changes

- Extract one typed, deterministic saved-to-effective resolver over the current stores and checked Run declarations. Reuse it at existing projection boundaries without changing which data each consumer reads or when it reads it.
- Pin effective behavior with pure and inert consumer fixtures: Desktop 3D and inverted Perspective, forced Fullscreen, Browser with unavailable Hands, Headset Build-slot publication and bundled personal overrides. Cover owner conflicts and existing queue read timing without adding preset-format compatibility tests.
- Record the four-PR design in this change's design artifact. This PR is only the resolver and parity tests. The new store starts empty; old Run preset records are not carried forward; the standalone Hands and Debug libraries stay. Store, consumer cutover and menu/tab changes are separate PRs.

## Capabilities

### New Capabilities

None in PR 1.

### Modified Capabilities

None in PR 1. The existing `platform-targets` and `control-panel` behavior stays in force; later PRs update specs as they introduce behavior.

## Impact

Control panel Run model and page/server adapters, package and publication projection seams, and targeted fixtures. No UI, API, persisted format, manifest, native runtime, package or publication policy changes.
