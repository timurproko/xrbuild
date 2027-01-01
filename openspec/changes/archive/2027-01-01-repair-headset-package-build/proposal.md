## Why

Headset package builds can mistake temporary Run settings for an edit to the saved app, and a Packaging library install can incorrectly make the workspace package graph stale. A failed Debug Test build also hides the useful reason and job output.

## What Changes

- Compare saved app settings before and after the browser build while retaining the admitted Run settings for the build and receipt.
- Exclude the headset toolchain installation folder from workspace package graph checks.
- Show a short preparation failure and retain redacted package job output in the Debug Test log and failure archive.

## Capabilities

### Modified Capabilities
- `control-panel`: Browser build settings guard and workspace package graph.
- `debug-module`: Preparation failure message and diagnostic archive.
- `pc-checks`: Embedded headset package job failure output.

## Impact

Headset Build, Debug Tests, workspace package readiness, and shared diagnostic redaction.
