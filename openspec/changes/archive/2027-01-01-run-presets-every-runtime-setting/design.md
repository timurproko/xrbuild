## Context

Run values are stored per platform in the app's working copy and in named presets, checked by one codec and projected onto
the manifest for runs, packages and publishing. Debug layouts were already among them; the overlay switch lived in the
app-local document with its own revision, and the Close button in `app.json` or, for a bundled app, its personal Run
overrides.

## Decisions

- Desktop's `debug` group holds `overlay` and `closeButton` beside `layoutIds`, each optional. Absent means the app's own
  choice, the rule every other Run value already follows, so old presets and working copies keep matching and keep showing
  what they showed. No migration writes anything.
- The effective overlay is the stored one, else the app-local switch of earlier versions. The view keeps that local value
  as `defaults.overlay`, which Reset returns to.
- The overlay route stays, and writes the working copy over its working revision like any edit. It refuses On with no
  layout shown, and refuses a platform other than Desktop.
- A write that stores overlay On while no layout of the written values exists, or that chooses layouts after none was shown,
  stores it Off in the same write. The earlier rule for the app-local switch, saved Off before such a write, stays for apps
  that still use it.
- A preset that stores overlay On with none of its layouts available shows no overlay; the switch reads Off.
- The projection sets `closeButton` from the Desktop values, so launch, packaging and publishing carry the value shown.
- The coverage test reads the block's section list, the controls' names in the sections and their models, and the Run
  declarations, then checks a changed value of each through the codec and the preset match. A new tab, or a named control
  missing from its list, fails it.

## Risks

- An old preset applied over an app with Close button on keeps it on, because the preset holds no choice. This is the
  absent-means-app rule; saving the preset again stores the choice.
