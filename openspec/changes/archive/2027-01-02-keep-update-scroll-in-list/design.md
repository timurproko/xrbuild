## Context

The list's visually hidden group-heading text is absolutely positioned. With the dialog as its containing block, a heading below the list viewport can grow the dialog's scroll extent. An expanded Details block also has its own height cap. Separately, a wrapped progress log's intrinsic minimum height can push actions out of the dialog in a short window.

## Decisions

- Make the review list the containing block for its descendants and let an expanded description take its full height in that list.
- Let progress log wrappers and their logs shrink within the shared column. Give the scrolling body more room on short viewports by using less vertical padding and gap there.
- Keep the capture menu width, row alignment and disabled states. Use the panel’s 18 px option icon size. An unavailable row is disabled without an explanation in the menu.
- Keep the dialog's overflow fallback for surfaces with no separately scrolling body; do not mask the extra scrollbar in the enhancer.
- Use a non-activating field container for a standalone colour swatch, and fit choice labels and toggle pills to their contents. Keep native label activation for checkboxes and radios; switches already activate on the track only.
- Give Environment the same shared section divider as Pointer. Keep the live status mounted for announcements but out of layout when empty, and don't reserve dropdown height for a standalone swatch.
- Centre compact controls in a dropdown-height track in the shared field grid rather than padding the control itself. A standalone swatch keeps its own height. Remove the Runtime and Debug switch height workaround.

- Leave the recording button’s divider to the shared run control while keeping its red recording fill and glyph.
- Share the corner grip with Debug board cards and keep the floating Test window’s scroll inside its frame so the grip is never clipped by it.
- Reserve the New project gap in the pinned footer, not at the scrollable end of the project list; keep the existing very-short-window fallback.
- Keep the Recordings viewer header’s layout; use the shared modal corner-action spacing, close button and platform badge.
