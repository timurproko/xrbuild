## Why

The Debug Test layout is consistent, but some questions still combine independent observations, a failed package build can hide its reason, and run copy and step attribution can disagree with what the test did.

## What Changes

- Ask for one observation at a time with Yes and No; keep Other only where neither answer fits and the panel cannot read the outcome.
- Show a concise package build reason in the existing warning block before Play, and keep successful measurement copy out of failed runs.
- Attribute the WebXR Hands browser launch and recording to the Browser step; make the Quest connection Wi-Fi instructions agree with the step and the actual cable state.

## Capabilities

### Modified Capabilities

- `pc-checks`: Single observations, Wi-Fi instructions and browser step attribution.
- `debug-module`: Package failure and failed run copy in the existing windows.

## Impact

Only Debug Tests and its use of the shared windows change. Live Pointer and Realistic models with Live Input are excluded. Tracker tuning and Turn wait may receive question text changes only. No package is built during Play and existing test logs stay readable.
