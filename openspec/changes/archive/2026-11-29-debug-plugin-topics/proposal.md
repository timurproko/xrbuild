# Proposal

## Why

A display, a hand tracker or a post-processing plugin knows things core cannot measure: device firmware, per-camera rates, model timings. Today a native plugin can only log text, set an input status or publish camera images, and a display plugin can report nothing at all. Plugins and apps need one way to hand structured values to the Debug module, without owning any visualisation.

This change builds on `2026-11-28-debug-module` and is implemented after it.

## What Changes

- Add a host function to the native plugin interface that publishes a JSON value on a debug topic, and one that asks whether a topic is watched. Plugins built against the older interface keep loading unchanged.
- Let a plugin manifest declare its debug topics (title, group, kind, fields), so the Debug library lists the plugin's cards before any app runs and says why a card is unavailable.
- Scope every plugin topic to its plugin, so two plugins cannot collide or impersonate core topics.
- Make the page-side call for apps public and documented: an app declares and publishes its own `app.*` topics through the SDK.
- Have the embedded synthetic hand provider publish one sample topic, used by tests and by the documentation.

Plugins publish data only. No plugin supplies a card, a layout or panel code; the Debug module draws every topic with its own card library. No private plugin is changed here.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `debug-module`: adds publishing from native plugins and apps, and manifest-declared topics.

## Impact

- `native/plugin-sdk`: two appended host functions and an interface minor version.
- `native/host`: plugin topic scoping, validation and rate limiting.
- `packages/control-panel`: `debugTopics` in the plugin manifest and library listing.
- `packages/sdk`: public `debug` declare and publish calls.
- `embedded/plugins/input-hands`: a sample topic from the synthetic provider.
- Docs: the embedded extension contract and the SDK guide.
