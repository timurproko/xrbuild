## Context

The overlay (`debug-overlay-dom.ts`) draws its toolbar and widget cards in a shadow root and sets CSS variables on the overlay root from Opacity: `--overlay-surface` and `--overlay-border` for backgrounds, and `--fg` and `--muted` moving toward white below half Opacity. The cards library (`cards.mjs`) is shared by the panel's Debug page and the overlay. It draws the Camera image area in its own fixed colors and dims a widget with no readings to 45 percent.

The header badges on Apps and Hands read their idle text from `IDLE_RATE` in `header-rates.js`; the charts' meter has its own fallback. The presets icon's Custom dot is one rule in `design-system.css`, drawn in the muted grey, which the Apps Runtime card overrode with the accent in `style.css`. The status bar draws a maintenance item as a 7 px dot and a label, and Reloading... as a one-em spinner and a label, with the same padding and gap. `Panel.handsInUse` builds the Hands section's in-use chips; before a run it puts a select's stored value into the plugin's `inUse` text.

## Goals / Non-Goals

**Goals:** Let a Camera widget's empty image area follow Opacity like the toolbar and the cards. Leave no widget text grey or dimmed at Opacity 0. Lay out the FPS readings like the Session widget's rows. Show -- for every missing number. Draw the Custom dot the same on every page. Put Reloading... where the maintenance item it replaces was. Spell a selected backend on the Hands chip as its option does.

**Non-goals:** Change the overlay's text whitening above 0 or for the toolbar's text. Change state colors. Change the Debug page's own widget colors at full Opacity.

## Decisions

- **The toolbar keeps reading `--overlay-surface` and `--overlay-border` like the cards,** so it fades with them, while its dropdowns and number field keep the solid field surface they draw.
- **The Camera image area takes `--overlay-image`,** the library's image black at the overlay's Opacity, and its label and note colors take `--image-fg` and `--image-muted`, whitened like `--fg` and `--muted`. Outside the overlay the library's own colors stay.
- **A waiting widget's dim follows the whitening.** Dimmed white text over the scene reads as grey, so the overlay sets `--app-debug-dim` from 0.45 at half Opacity up to 1 at 0. The library falls back to 0.45 where the variable is unset, so the Debug page is unchanged.
- **FPS readings reuse the Session widget's record list** (`dl.app-debug-record`), so their size and alignment follow Session's by construction. The group labels drop their smaller size and extra fade.
- **The header badge's -- takes the unit's grey from the tone it lacks.** Only a live rate carries a good, warn or bad tone, so one rule colors a toneless value like its fps label; a failed hand state keeps its red. `headerRateText` rounds to whole fps for both badges; the Debug FPS widget keeps its decimal.
- **One no-value string per owner.** The cards library's `NO_VALUE`, the meter's fallback and `IDLE_RATE` all read `--`; tests derive from the owners.
- **The Custom dot rule uses the accent in `design-system.css`,** and the Runtime card's override goes, so every page draws it from one rule.
- **The reload spinner keeps its one-em size but takes the dot's width in the row.** Negative side margins of half the difference center it where the dot is, so the label starts at the same place; the dot size is one custom property, `--xrb-status-dot`, that both read.
- **The Hands chip takes only an option label's case.** Before a run, the label, less a trailing note in parentheses such as "(default)", replaces the value when the two are equal ignoring case. A label worded otherwise keeps the value, and saved values stay the plugin's identifiers. The rule lives in `panel.ts`, not `plugin-manager.ts`, which is a build recipe input.
