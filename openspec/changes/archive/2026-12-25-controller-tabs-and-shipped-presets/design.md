## Context

Display → Controllers draws each hand's controller with a binding menu per input. Both hands were drawn one under the
other, in both the expanded and the compact Settings view. Controller bindings are a Headset Run value, chosen through
the block's one Headset Run presets menu. The runtime ships three controller schemas, but they reached that menu only
through a once-only copy that runs for a workspace with a controller schema store.

## Goals / Non-Goals

**Goals:**

- Show one hand's bindings at a time, with a quick switch between Left and Right.
- Make that switch a reusable design-system block, styled like the status bar's console tabs.
- Offer the shipped controller schemas in the Headset Run presets menu in every workspace.

**Non-Goals:**

- Changing the controller drawing, its callouts or the binding menus.
- Adding built-in presets for Browser or Desktop, or for other Headset values.
- Removing copies that an earlier panel start already made of the shipped schemas.

## Decisions

- **A separate block, not a `Tabs` variant.** `Tabs` draws the shared accent underline, drag reorder and overflow.
  A secondary switch needs none of them, so `SecondaryTabs` is its own small block: ARIA tabs with arrow, Home and
  End keys, pinned order (`data-xrb-tab-pinned`), and the console tabs' pill. A shared indicator mounted on a
  plain-markup strip is hidden by its CSS.
- **The hand choice is the browser's.** The chosen hand is stored in browser-local storage, like other view choices,
  not in the app's Run settings: it changes what is shown, not what runs.
- **The section draws one hand.** `mountControllers(island, hand)` draws only that hand without its own heading, since
  the tab names it. With one declared side there is no strip and the heading stays.
- **Built-in presets live in code.** `portable-run-builtins.ts` lists them per platform with ids `builtin:<schema id>`.
  They are listed before the workspace's presets in the Run settings view and are never written to
  `config/run/portable-presets.json`. Library edits that name one are refused; Apply copies its values into the app's
  working copy without locking the library. Their names are reserved, so a workspace preset cannot take one.
- **Bindings only.** A built-in preset's values hold `controllers` alone, so applying one is a whole Run choice: the
  shipped bindings with the block's default values. Reset to defaults still leaves the app's own mapping, which no
  preset names, so it shows Custom.
- **The copy skips them.** The once-only copy treats the built-in presets as listed presets, so a shipped schema is
  never copied and copied names avoid theirs.

## Risks / Trade-offs

- A workspace whose earlier start already copied the shipped schemas keeps those copies beside the built-in presets.
  The person can delete the copies; they are not removed automatically.
- Preset menus that mark a preset `readOnly` hide its Rename and Delete, block dragging it and leave it out of Save
  preset's targets. Other menus keep using `readOnlyIds` and `protectedId` as before.
