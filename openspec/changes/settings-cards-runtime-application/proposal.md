# Proposal

## Why

The two cards under an app's workflow cards read unevenly. A switch shows no word for its state, so a person reads its colour to know whether Fullscreen, the frame-rate governor, Sound effects, Music or the debug Close button is on. The upper card is named Settings although every card on the page holds settings, and the governor's name says how it works rather than what it gives. The App card cannot fold and stacks every group, so a long one pushes the rest down.

## What Changes

- A switch shows On or Off on its right by default. A switch with side labels of its own, such as Camera Projection's Orthographic and Perspective, keeps them.
- The Settings card is named Runtime. Its tabs, saved order, remembered tab and fold keep their saved keys.
- The desktop Run switch Frame-rate governor is named Adaptive FPS and sits in Render, after its dropdowns. Where an app has no Render section it stays with the other switches. Its saved value keeps its key.
- A Run declaration field may take the placement `render`, which only a switch may use.
- The App card is named Application and folds like Runtime: folded, its sections become reorderable tabs in its header; unfolded, they stack. It remembers its tab, fold and tab order apart from Runtime.
- Application's sections are General (the app's own settings no section names), each section the app declares with the new manifest key `appSettingSections`, then each library's parameters and Controllers.
- Messages and documents that name a place as Settings > … say Runtime > …, or Application > Controllers.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: the Runtime card's name, the On/Off switch words and the Application card's folding tabs.
- `app-settings`: the Application card and app-declared setting sections.
- `app-library-parameters`: each library's parameters are an Application section, a tab when folded.
- `controller-mappings`: Controllers is one Application section, a tab when folded.
- `hand-input`: the governor's setting is named Adaptive FPS and sits in Render.

## Impact

The control panel's React settings cards, its switch block and stylesheets, its Run declaration placement, its manifest validation and the messages that name a Settings place. A person sees On or Off beside each switch, the new card names, Adaptive FPS under Render and a foldable Application card. No saved value or key changes; a manifest without `appSettingSections` shows its own settings under General.
