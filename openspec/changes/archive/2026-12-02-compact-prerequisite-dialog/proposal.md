# Proposal

## Why

Install prerequisites currently inherits a tall streaming-log template, adds another file-row margin and separates Install from the file picker. A compact shared layout will remove those empty areas and keep setup actions in one predictable position without changing installation behavior.

## What Changes

- Give shared progress dialogs one token-owned section gap of about 16px, without additive child margins.
- Provide a reusable compact-details variant with content-sized, bounded scrolling output and the existing Copy action.
- Put setup Install or running Cancel at the right of the file-picker row; retain that alignment on an action-only row when no file is required.
- Hide the entire setup file/action section after success, leaving the status header, details and corner close control.
- Preserve status states, keyboard/focus behavior, file picking, copying, cancellation/resume, refresh and Reinstall variants.
- Keep Rebuild and job progress streaming logs fixed-height while applying the shared section rhythm consistently.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Shared progress section spacing and reusable compact prerequisite details.
- `hand-postprocessing`: Prerequisite dialog action placement and successful-state file/action removal.

## Impact

- Shared UI: `packages/control-panel/ui/design-system.css` and its design-system documentation.
- Setup UI: `packages/control-panel/ui/hands-mesh-setup.js` and `hands.css`.
- Focused setup-browser, design-system, Rebuild and job-log regression coverage.
- No server/API, dependency, runtime, native host or packaged-app changes. No files belonging to the parallel hand-package pipeline change will be edited.
