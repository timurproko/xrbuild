## Context

While no app runs, `saveRenderEdit` writes a Render edit into the current platform's saved Run values. A preset replaces the whole `render` group. Eye width went through `patchRenderIntent` over the merged intent; every other field was written as picked.

`projectPortableValues` lays the saved `render` group over the app's own `rendering` and `renderingPreset` from `app.json`, unless the group names a preset, which then replaces them. The page's project manifest already carries the saved values; `served.manifest` is the app's own.

During a run, `patchRenderIntent` drops a choice equal to the value the run would otherwise use, judged with the run's report.

## Goals / Non-Goals

**Goals:** A field picked at the value it would show without its saved choice keeps no saved choice, for every Render field while no app runs.

**Non-goals:** Change the Default entry of the fields that have one, a run's edits, preset picks, saved keys, Run presets, packaging or the runtime.

## Decisions

- `patchSavedRender(manifest, saved, patch)` in `render-settings.js` works out the next saved group. For each field it compares the picked value with the value that field resolves to under the saved group without it: the group alone when it names a preset, else the app's own intent with the group over it. An equal value removes the field; another is saved; `null` (Default) removes it.
- The comparison is the one `patchRenderIntent` uses (`renderValues`, then the panel's defaults for Eye width, Resolution and Type), shared as one helper. Without a run there is no report, so a field the app gives no value for, such as Anti-aliasing with no `renderingDefaults`, is saved as picked.
- The idle save passes `served.manifest`, the app's own, not the page manifest, which already holds the saved values and would make the app's own choice for that field look unset.
- An existing saved choice equal to the picked value stays, as in `patchRenderIntent`.

## Risks / Trade-offs

- A choice saved before this change stays until the field is picked again; it shows the same value as before.
- Picking the shown display default of a field whose app gives no idle value (Off for Anti-aliasing or Ambient Occlusion, 100% for Render scale) still saves it, since the app's own value is unknown until it runs; Default clears it.

## Validation

Capture the Render tab of an app with `renderingDefaults` and an `app.json` Anti-aliasing choice before and after, with the field's list open after it returns to the inherited value, and the saved values after each pick. The new Render browser test picks another value and then the inherited one for Ambient Occlusion, Anti-aliasing, Render scale, Eye width and Resolution, and a field over a saved preset, checking the saved group and the list each time. The rendering settings unit test covers `patchSavedRender`, Type included.
