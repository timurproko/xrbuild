## Context

A running managed app already polls the panel's live Debug state (`/api/debug/overlay`) for preset changes made while it runs. The shared Overlay options and the shortcut live in the Debug library and were read only when the app started. The native host registered the shortcut once from its launch configuration.

## Goals / Non-Goals

**Goals:** every Overlay option and the shortcut reach a running app within one poll, a shown overlay redraws without a restart, and the Runtime card's Debug tab edits the same options in a dialog.

**Non-goals:** live changes for packaged apps, browser-only previews, or the Widgets editor in the dialog.

## Decisions

- **Ride the existing poll.** The live state answer gains `options: {overlay, shortcut}`. The panel caches the library read for two seconds and drops the cache on every Debug write, so polling apps add no steady library reads and a write shows on the next poll.
- **Panel changes win per option.** The overlay keeps the in-app toolbar's choices as an override. When the shared options change, each option that changed replaces the override's value for that option; options the panel did not change keep the toolbar's choice. This keeps the person's last action in force on both sides.
- **Redraw in place.** The overlay mount gains `setOptions`, which lays out again without rebuilding the cards. A preset swap in progress keeps options set after it began. Options that change while the overlay loads are applied once it mounts.
- **Shortcut over the launch pipe, only when the host knows it.** The host reads `k<shortcut>\n` from the governor pipe and rebinds while keeping visibility. Its status line reports `debugShortcut`; the panel sends the command only when that field is present, because an older host reads each character as a separate command and a shortcut such as F12 would toggle the governor.
- **The dialog reuses the board's Overlay fields.** `overlayFields()` in the Debug plugin's board is shared by the Overlay tab and the new `mountOverlaySettings()`, so both edit the same document through the same save rules. The dialog frame reuses the Hands dialog's styles.

## Risks / Trade-offs

- A host built before this change keeps its shortcut until restart; the overlay script still uses the new one in the page, so the in-page key works and the host's old key keeps working too until the next start.
