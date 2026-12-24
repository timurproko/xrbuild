## Context

`pluginMeta` reads `xrb-plugin.json`, validating each runtime setting in `settingFields`, which refuses unknown fields
on a setting. The settings card folds every runtime setting whose parsed `advanced` is true. A core released before the
per-setting flag refuses `advanced` on a runtime setting but never checks the manifest's top-level keys.

## Decisions

- **Fold at read time.** `pluginMeta` sets `advanced: true` on each runtime setting the list names, so the card, the
  saved values and every other reader see the same parsed setting as for the per-setting flag. No UI changes.
- **Top level, not inside a setting.** The older core ignores unknown top-level keys, so a plugin carrying the list still
  loads there, with its settings unfolded.
- **Runtime settings only.** The list names keys of top-level `settings`. Panel settings keep refusing the fold, so a
  panel setting key is refused like a missing key.
- **Strict like other manifest fields.** A non-list, a non-string, a repeated key or a key with no runtime setting
  refuses the manifest, as an invalid `dependsOn` or `shownWhen` does, so a typo is never silently left unfolded.
- **Either route, one result.** A setting both listed and flagged folds once; nothing else about a setting changes.

## Risks

- A plugin whose list names a setting it later removes stops loading until the list is fixed; the error names the key.
