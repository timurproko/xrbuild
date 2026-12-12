# Proposal: Desktop delivered-input source

## Why

Desktop needs a real authenticated stream of input delivered to its managed document, not a recorder of browser enqueue intent. The coordinator approved splitting native observation from the later consumer-applied Pause protocol so this first delivery is independently useful and testable.

## What Changes

- Provision managed Desktop launch bootstrap and native run/browser/main-frame/document/approved-route authority; register current sources through an authenticated bounded observation lane.
- Observe actual trusted document mouse/key/text, edit/composition and delivered paste evidence through a private early renderer observer. Complete native absolute mouse/buttons/wheel, focus/capture-loss, key/character/IME forwarding. No OS hooks, field snapshots, independent clipboard reads, field-specific handling or visible UI.
- Validate the wire and clock/order/bounds against the real native producer, with source loss/retirement and idle-source availability.
- Separate observation availability from capture readiness: sources expose unsupported applied controls and captureReady:false. No fake initial application receipt, new Pause control or digital Record eligibility.
- Implement and run a real software-rendered windowless CEF fixture and build the actual host. Synthetic broker tests supplement rather than replace native acceptance.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `input-capture-targets`: authenticated native delivered-input observation, focus/mode/lifecycle boundaries, clock/order/bounds, and explicit observation-only availability.
- `hand-recorder`: privacy documentation and unchanged unavailable digital capture until its later prerequisites land.

## Impact

Native host presenter/browser/renderer/document authority and observation transport; panel managed launch/lifecycle and broker; published API types/inventory; native and Node fixtures/docs. Existing hand acquisition/raw API, plugin ABI, recordings/readers/settings and UI remain unchanged.

## Delivery boundary and follow-up

This PR merges only with a production source returning actual delivered input and a passing native fixture, never as broker-only scaffolding. Applied Pause/Resume frontiers, runtime-hook ACKs, uncertainty/reconciliation and five-second control retirement belong to a separate subsequent PR which extends this native fixture. Clip integration follows both. No second OpenSpec change is carried here.

Observe all delivered typing as-is. Clips may contain what was typed.
