## Context

A browser lists microphones with empty names until the page may use the microphone. The panel read the list on load and,
when names were hidden, added an item that asked the browser once it was picked. The design system's dropdown draws its
open list from the owner's data attributes only when it opens, or when a redraw replaces its owner; a list open while the
options change kept showing the old ones. Every later reading of the microphones marked the list as loading, which
disabled the button and so closed an open list.

## Decisions

- The dropdown's owner gets click and key handlers (the owner pattern the Hands layer picker already uses). They run before
  the design system's document listener opens the list, so the browser's question and the open list appear together, on
  the person's own click or key. Only a click or an opening key (ArrowDown, ArrowUp, Enter, Space) on the closed button asks.
- The permission is read with `navigator.permissions.query({ name: 'microphone' })`, which never asks. After a failed
  question, `denied` means refused and anything else means closed, which is asked again at the next opening. A change of
  the permission reads the list again.
- The stream stays open only while `enumerateDevices` runs, then its tracks stop.
- Only the first reading marks the list loading. Later readings keep the last list drawn and the button enabled.
- `redrawOpenDropdown(owner)` in the dropdown enhancer draws an open list again when its options, labels or disabled
  options changed, keeping focus on the same option; `Select` calls it after each draw. Native selects already redraw an open
  list from their mutation observer.
- The short name is display only, in `shared/models/device-names.ts`: the first bracket that starts a word (so `Realtek(R)`
  opens none), matched to its closing bracket, so brackets inside the name stay. Values keep the full device name.
- While names are hidden a chosen microphone is listed by its short name without "not connected": whether it is connected is
  unknown until the names are read.

## Risks

- Chrome's own question shows its preview of the computer's real microphones; the panel's page receives only what the
  browser then lists.
- A browser without the `microphone` permission query treats every failed question as closed and asks again at each
  opening; where the page is blocked, the browser refuses at once without a question.
