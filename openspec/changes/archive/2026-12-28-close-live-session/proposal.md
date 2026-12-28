# Proposal

## Why

The accepted live-session changes are in local commits, but the guides and specifications still describe older AI, panel and headset workflows. Bring them into one review without rewriting the session or touching the running development environment.

## What Changes

- Preserve the live commits and reconcile the AI key, routing, relay and app settings documentation with the shipped screens and behavior.
- Document the panel's quieter job and status feedback, portable settings, Debug presets and UI Kit options.
- Update the local Headset Run guide and PC check for the browser page with manual entry and the optional signed development launcher. Document launch preparation, Stop, reloads, timing history and the first-Play-while-asleep gap.
- Compare type checks against a separately installed default-branch snapshot. Fix only session regressions and remove confirmed session leftovers; leave unrelated baseline failures alone unless a required check needs a repair.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `agents`: Storage and provider controls, key inventories and actions, basic chat defaults, relay consent and recovery, device management and app routing.
- `app-runtime`: App AI eligibility and clipping at the immersive panel edges.
- `app-settings`: Editable effective settings for bundled projects without writing product sources.
- `control-panel`: App AI, background feedback, status and maintenance controls, and Run settings presentation.
- `platform-targets`: Headset browser and optional launcher, Cable/Wi-Fi readiness, stop/reload semantics and sanitized timing history.
- `controller-mappings`: Built-in Headset preset behavior remains separate from Debug preset ordering.
- `debug-module`: Stored menu order is independent of the default preset and layout composition order.

## Impact

Control panel, AI extension, local headset runtime and SDK preview, Debug and embedded UI Kit. The documentation and PC verification script change with this delivery. No new packaged-launch behavior, simultaneous-input guarantee or private workspace changes are in scope.
