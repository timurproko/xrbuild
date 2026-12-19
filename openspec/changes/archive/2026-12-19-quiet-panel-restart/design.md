# Design

## Context

A panel restart replaces the whole server process. The page used to cover itself with a Restarting dialog until the replacement answered and then reloaded, which locked the page for about 19 seconds.

## Goals / Non-Goals

Show one status-bar label in place of Restart on every restart path, keep the page visible, and resume or reload it without a modal. Warm handoff of the server, and swapping only the page without a server restart when just page files change, are separate work and stay out of this change.

## Decisions

- One module owns the waiting state. Every restart path marks the document as away; sending controls are paused by a selector, with a local-only mark for buttons that never reach the panel. Nothing is queued: a press while away does nothing.
- The ping reports `ready` and `uiRevision`. A replacement that answers but stays not ready is swapped in after a 10 second grace, so only a missing replacement counts as a failed restart.
- `uiRevision` hashes the page files and every browser file served from outside the page folder (SDK, charts, viewer, React and loaded panel-extension files), cached by size and modification time. An unchanged value lets Apps, Plugins and Settings resume in place; any other page reloads.
- Scroll, console tab, focus and typed text are saved before a reload and restored once startup reads settle. Restored text goes only into a field with the same id, name and type.
- A failed or over-30-second restart replaces the label with the readable notice offering Restart and Close.

## Risks / Trade-offs

- A page that resumes in place keeps old in-memory state; the fingerprint must cover every file the page can load, which is why outside files are included.
- A paused control that redraws its own tooltip would lose the wait message; the observer restores it and keeps the control's own text for when the page returns.
