## Context

Design library block pages frame a fixture document. Some fixtures drew a view with copied markup or an older helper (the Controller map used `controllerMapHtml` with both controllers and their headers; the Publisher Settings states built a destination row by hand; the Context menu page drew menu markup). The app moved on and those pages kept the old look.

## Decisions

- **Draw through the app's calls.** Each block fixture calls what the app calls: `showSettingsCard` and `mountControllerIsland` for the Controller map, `mountSettingsPage` and `showSettingsContent` for the Plugin card and Publisher Settings states, `showWorkflowCard` for the Publish tab states, `createVersionMenu`, `mountPresetMenu` and `installFullscreenScreenMenu` for the Context menu, and `mountTabOverflow` and `mountHandsPresets` for the Hands panel. Only the data is sample data.
- **One controller island call.** `mountControllerIsland` in `controller-mapping.js` fills and wires a Controllers tab island. The Run settings and the library fixture both use it, so they cannot wire the island differently.
- **Storage stays in the frame.** Frames share the panel's origin. `memory-storage.ts`, imported first by every fixture, replaces `localStorage` in the frame with an empty in-memory store, so a fixture that picks a tab or folds a card neither changes the person's panel nor depends on what they chose. `theme.js` runs earlier and still reads the real storage, so frames keep the panel's theme.
- **Anatomy, not pixels.** The parity test reads a signature of a block: each element kind (tag, classes, role, under its parent's kind) that is not under `display: none`, with its display, position, flex direction, grid track count, font size and weight, text case, border, radius and padding. Repeated rows collapse into one kind, and classes that only carry a value's state (ok, warn, selected…) are dropped, so sample data may differ from the app's. Text, widths and colours are left out. The library's card or panel is given the app's width before it is read, since the controller map and the Hands tabs lay themselves out by width.
- **Shared kinds for plugin fields.** A plugin card's fields are that plugin's own, so for the Plugin card the test compares only the kinds both sides draw, and requires the card heading and the field grid on both.

## Risks

- The test starts the panel with this repository's plugins; the Plugin card case reads the bundled hand input plugin's card.
- A real layout change in the app fails the test until the library page follows, which is its purpose.
