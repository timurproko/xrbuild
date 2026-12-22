## Context

The panel answers the running app's overlay on `/api/debug/overlay`. A GET with `presets` lists choices for the toolbar, and a GET with `preset` returns one preset's overlay config. Both answered from the whole Debug library. The run's presets are known twice: the runner's state holds the ids the run started with (`debugLayoutIds`), and a live choice the panel posts for the run is kept with its binding.

In the app, `DebugOverlay` owns visibility and config, and `mountOverlay` draws the toolbar and one sheet of cards per eye in a shadow root. A config change disposed the mount and drew a new one, toolbar included.

## Goals / Non-Goals

**Goals:** Name the field Presets everywhere a person reads it. Offer in the app only the presets its run shows. Fade overlay changes. Make Opacity cover the toolbar and keep text readable at low Opacity. Put a Hands layer card's header on one row.

**Non-goals:** Rename saved keys (`debugLayouts`, `layoutIds`) or code names. Change what a packaged app offers. Let the combined overlay of several presets be chosen again from the toolbar after switching away from it.

## Decisions

- **The run's presets come from the live choice, else the launch ids.** A live choice bound to the current run wins; otherwise the runner's `debugLayoutIds`. The list keeps library order. A `preset` read outside the list answers 404, so a stale toolbar cannot show a preset the run does not.
- **A preset switch replaces cards in place.** When the shown overlay gets a config with the same card library and charts module, `DebugOverlay` asks the mount to `replace` it instead of drawing a new mount. The mount fades the current cards out, lists the choices again, mounts the new cards and fades them in. The toolbar keeps its element, its open state and the person's placement.
- **Hiding lets the mount leave first.** `DebugOverlay` retires a mount by awaiting its `leave` (a fade of the overlay root with input turned off), then disposes it. Disposing the whole overlay disposes leaving mounts at once.
- **Fades change opacity only**, 180 ms in and 120 ms out, with cards arriving 30 ms apart for the first five. Moving or scaling cards would shift the boxes the cursor-above-overlay check measures. `prefers-reduced-motion: reduce` is read at each change, so a system setting change applies without a remount.
- **Opacity drives the toolbar through the same variables as the cards** (`--overlay-surface`, `--overlay-border`).
- **Text whitens below half Opacity.** The overlay's `--fg` and `--muted` move linearly toward white from 50 percent down to 0. Above half the background still sets labels apart; below it the scene does not. Tone colors use their own tokens and stay.
- **The layer grip stays centered and absolute**, now at the header row's height. The title is capped at half the card less the chevron and half the grip, with an auto margin keeping the controls at the right edge. While the grip shows, badges and Install take the second row at every width, so nothing on the first row reaches the grip.

## Risks / Trade-offs

- Machine meter labels and values set their colors when they draw, so after an Opacity change they follow on their next sample, about a second later. Other text follows at once.
- At the narrowest Hands sidebar a long built-in title, such as Constraints, ends with an ellipsis, because the grip sits at the center.
- The combined overlay of several presets has no id, so after switching away from it in the app it cannot be chosen again until the panel posts it. This was so before.

## Validation

A server test covers the Preset list for a run's launch presets and for a live choice, and the 404 for other presets. A browser test mounts the real overlay, shows and hides it with the shortcut, switches presets in its toolbar and reads the running animations, the toolbar's background and the text colors at Opacity 0, 25 and 70 percent, and repeats the steps under reduced motion. A browser test on the Hands Layers tab checks the one-row header, the title style and truncation before the grip. Each test fails without its change.
