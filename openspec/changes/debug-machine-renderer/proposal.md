# Proposal

## Why

Frame rate alone does not say why an app is slow. To tell a CPU limit from a GPU limit, a memory problem or an expensive scene, the Debug module needs machine load, a description of the machine and the renderer's own counters. None of these is measured today.

This change builds on `2026-11-28-debug-module` and is implemented after it.

## What Changes

- The host publishes a machine topic once a second while watched: CPU load, GPU load, memory in use and video memory in use, with totals.
- The host publishes a system record once per run: screen, window, GPU, CPU and core count, memory, operating system, and the active display and input providers.
- The SDK publishes a renderer topic: three.js draw calls, triangles, geometries, textures and shader programs, counted over both eyes, plus eye size.
- The card library gains a machine card with four meters. The built-in Performance and Everything presets gain the machine, renderer and system cards.

Not in this change: per-process breakdowns, temperatures, history export, non-Windows hosts.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `debug-module`: adds machine, system and renderer topics and the machine card.

## Impact

- `native/host`: a sampler for system counters that runs only while watched, and the system record.
- `packages/sdk`: renderer counter collection in the render path.
- `embedded/plugins/debug`: machine card and built-in preset defaults.
