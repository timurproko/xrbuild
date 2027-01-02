## Context

A `device` setting with source `audio-input` reads the computer's microphones in the panel's page. The browser hides their
names until the page may use the microphone, and the person's opening of the dropdown asks for it. Nothing else could ask
again or read the list again. On Headset the dropdown replaced the list with System default alone and, where the saved
value named a computer microphone, marked it not connected with a warning dot, though a headset run never uses it.

## Decisions

- Refresh is a menu of its own (`#audio-input-menu`) built like the Display dropdown's Refresh displays menu: a
  `MenuItem` drawn with `drawInto`, placed with `placeMenu` and closed with `closeMenu`. The dropdown's owner opens it on
  `contextmenu` and on the ContextMenu key or Shift+F10, which focus its row; Escape returns to the dropdown. One menu
  serves every microphone list, since they all show the same reading.
- `refreshAudioInputs()` marks the reading loading, so the dropdown shows Refreshing, disabled, as the first reading does.
  While names are hidden and the last question was not refused, it asks as the opening does; otherwise it only reads.
  A failed question now also ends the loading state.
- On Headset the dropdown keeps the saved value in its field and labels it Headset microphone, disabled. The saved value
  is never rewritten, so Desktop and Browser show it again, and no menu, line or warning is drawn.

## Risks

- A browser without the `microphone` permission query treats every failed question as closed, so Refresh asks each time;
  where the page is blocked the browser refuses at once without a question.
- Headless Chrome answers its own question; the Chrome check gives the person's Allow through DevTools to the page's
  origin, as Chrome keys it.
