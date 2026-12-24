## Context

The Debug plugin stores presets in `config/plugins/debug/presets.json` (version 2), validated strictly by `validatePresets`. Board edits go into the custom values; the first edit of a saved preset copies it there (`forkCustom`) and only Save preset (`savePresetFrom`) writes a preset. The same card library (`cards.mjs`) draws the board, the app page and console cards and the in-app overlay, which loads it from the panel. Apps receive presets as overlay configs whose widgets the runtime checks with `validDebugWidget`; composed layouts give every card its own id.

The Widgets list is built by `libraryGroups`, which regroups entries and adds reasons from the running app's declarations. The shared grid used `repeat(auto-fill, minmax(min(100%, 300px), 1fr))`; at about 1040 CSS px of window width the board is under 616 px, so it showed one column.

## Goals / Non-Goals

**Goals:** choose per preset which items each widget's cards show; apps and packages honor the choice; a Widgets list that looks the same running or stopped; two board columns wherever the sidebar, at its default width, sits beside the board.

**Non-goals:** per-instance item choices (two Machine cards of one preset share them); changing what any card can show; a way to add app-declared topics while stopped.

## Decisions

- **Stored per topic in the preset.** An optional `hidden` map, topic to item keys, on each preset and the custom values. It is omitted when a widget shows everything, so older presets read unchanged and need no version bump. The gear is on the library row, which names a topic, so the choice belongs to the topic within the preset.
- **Choices travel on the cards.** `shownPreset` moves `hidden` onto each card as `hide` when the plugin resolves layouts or a preset for apps, and in the console Debug tab. Cards of several presets composed into one overlay then keep their own preset's choices, which a preset-wide map could not state.
- **Items are the card's own parts.** `widgetItems` lists, in card order: FPS headline values, reading rows, Page rate limit and frame-time bars; Machine meters, drives and the history graph; Session rows plus one In use item for the host's per-input lines and the app's in-use rows; the fields of generic cards. A card skips hidden parts; the Machine history traces only the meters shown. Choices for items a declaration does not list are kept.
- **Board edits as usual.** A gear change goes through `editActive`, so it forks a saved preset into the custom values like a width change, and mounted cards redraw from their last readings without a full board redraw.
- **The dialog uses shared components.** `debug-widget-items-dialog.tsx` composes the shared `Dialog` and `Checkbox` in an `xrb-dialog xrb-progress-dialog`; the core Debug page passes it to the board, which shows no gear without it.
- **Running list equals stopped list.** The board builds the list from plugins and the preset's cards only, never live declarations, and disables its rows and drops their grips while an app runs. The gear stays usable, as the board's cards stay editable while an app runs.
- **260 px minimum track.** Two tracks and the 16 px gap need 536 px, which the board has at every width that keeps the sidebar beside it at its default width (the page stacks below 1001 px; a test checks 1001 and 1040 px). A sidebar widened by hand can still leave room for one column. The app page shares the rule.

## Risks / Trade-offs

- An app built with an older runtime refuses live overlay configs whose cards carry `hide` until it is rebuilt; the Rebuild notice already asks for that, and its launch overlay honors the choice because the launch config is not checked and the card library comes from the panel.
- An older panel reading a presets file with `hidden` reports it unreadable and shows the built-ins; the next save there keeps a copy as `presets.corrupt.json`.
- App-declared topics no longer appear in Widgets while their app runs, and adding is disabled then, so a new app topic cannot be added from the list; a preset that already holds one keeps it and lists it under App.
