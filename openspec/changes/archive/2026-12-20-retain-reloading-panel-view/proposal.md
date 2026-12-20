## Why

A panel restart with changed browser files swaps to a new document before its page data has loaded. The old view disappears and Apps can show only its header and Reloading label. A restart that resumes the existing document does not have this gap.

## What Changes

- Retain the outgoing view and Reloading status during a panel-initiated same-route document reload, then reveal the initialized replacement without a fade or dialog.
- When the browser cannot retain the outgoing view or the wait exceeds its limit, show a nonblank loading state instead of hiding the contents without feedback.
- Keep the existing warm-resume, saved-view, and restart failure behavior.

## Capabilities

### Modified Capabilities

- `control-panel`: Preserve the visible workspace through a restart or an idle development reload that needs a fresh document.

## Impact

Shared panel browser navigation, page readiness, and browser coverage. No change to worker preparation, requests held by the front, in-place stylesheet swaps, or external browser reloads.
