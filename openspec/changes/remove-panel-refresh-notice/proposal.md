## Why

This live session improves developer-panel feedback and safe workspace parity. File changes should use the existing Restart instead of a toast, and fresh developer copies should automatically get installed integrations without sharing the normal workspace's writable state.

## What Changes

- Remove the file-change toast, Refresh action, and automatic page reload path.
- Remove its unsaved-field/dialog tracking and job-status endpoint, along with obsolete tests.
- Keep shared asset-change detection and loaded stylesheet replacement without page reloads.
- Mark the existing bottom-left Restart item for other assets, unmatched CSS or a failed CSS swap, retaining normal work blockers and clearing after a fresh document loads.
- Reuse the current Restart action, which already restarts the server and replaces the browser document; prioritize that action until the changed browser assets are loaded.
- Document and cover status-bar signaling without toast or automatic refresh.
- Route fresh repository-mode launches through the existing isolated snapshot launcher, selecting the linked main workspace read-only or an explicitly configured source in independent checkouts.
- Keep snapshot state outside Git, share no writable source paths, and align shortcut/server identity while retaining snapshot reuse, runtime copying and restart leases.
- Give Hands and Debug theme-aware SVG favicons matching their existing panel glyphs through the shared page-identity helper.
- Keep explicit Restart waiting through responsive snapshot preparation with real progress, bounded missing-server recovery and fully readable failures; retain no-copy restarts of prepared snapshots.
- Use Preparing workspace consistently for startup and restart preparation headings.
- Recover proven-dead host-builder locks, keep live or unsafe ownership protected, omit transient snapshot state, and prevent Restart/Rebuild races with readable build failures.
- Complete snapshot copying and readiness inside Preparing workspace before serving, using the existing preparation recipe and shared build-style title counters with named steps.
- Make Apps and Hands share one header-rate widget and idle glyph without page-specific style tuning.
- Keep development server children and Restart replacements hidden on Windows while preserving log streams, and audit preparation/native subprocess paths.
- Preserve the source checkout's saved embedded project choices in rebound independent working generations on first copy or explicit refresh, without copying caches/leases or overwriting development edits during reuse.
- Explain failed artifact plans with bounded unlisted verified-input lookups and exact staging locations, without introducing legacy filename aliases or weakening packaging gates.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Development asset changes use live stylesheet replacement or existing Restart; fresh development launches provision an isolated installed workspace automatically.

## Impact

Affects the panel browser reload client, existing status bar, obsolete dedicated status endpoint, focused tests and development documentation. Shared toast components/styles and the asset watcher/event stream remain in use and are preserved. Automatic launch selection reuses the existing copier and snapshot lifecycle; private sources and settings never enter core Git.
