## Context

Render's model (`renderModel`) builds every Render dropdown. A field chosen over its preset or app gets a Default entry that clears the choice. During a run, an edit goes through `patchRenderIntent`, which drops a choice equal to the value the field would otherwise have. While no app runs, an edit is written into the app's saved Run values as it is, so a value equal to that inherited value is still saved.

Adaptive FPS is a `settings-subgroup` section with an `xrb-section-label` heading and the `xrb-section-divider` line above it.

The status bar (`status-bar.js`) hides Rebuild while a Rebuild, Rebuild all or app Rebuild is queued or running. An Update blocks Rebuild, so a needed Rebuild showed greyed while an Update ran, including the `update` job the panel starts after a restart to finish workspace plugins. A restart shows `Reloading...` with a spinner in the item's place.

## Goals / Non-Goals

**Goals:** Eye width lists only Full and Panel; returning it to its inherited value leaves no choice behind, idle or running; Upscale and Upscaler form their own section, labelled Upscaler, with fields named Resolution and Type.

The status bar says when a Rebuild or Update is under way, in the style of `Reloading...`, instead of a greyed or missing item.

**Non-goals:** Change what needs or blocks Restart, Rebuild or Update, or the Default entry of the other Render fields, any saved key, Run preset format, launch parameter, packaged value or runtime behavior.

## Decisions

- Eye width has two values, and one of them is always the inherited one. Once picking it clears the choice, Default adds nothing, so Eye width does not offer it.
- The idle save of Eye width works out the next choice with `patchRenderIntent`, over the app's own choices with the saved group on top unless the group names a preset, the way the panel reads them for display. The other fields keep their idle save as it is.
- The Render model returns the two upscale dropdowns as `upscaler`, and the Render section draws them in an Upscaler section with the same classes as Adaptive FPS, so it gets the same heading, spacing and divider.

- A second status-bar label, `data-status-working`, uses the Reloading label's classes, so it has the same spinner, size and place. It reads `Updating...` during an Update, which also rebuilds, because the job is the Update; `Rebuilding...` during a Rebuild, Rebuild all, or an app Rebuild while Rebuild is needed. An app build alone does not show it, since a Run builds its app too.
- While the label shows, Rebuild and Update leave the bar. Restart stays under More, disabled with its reason as before.

## Risks / Trade-offs

- An app that already saved Eye width Full keeps that saved Full. It shows Full, as before, and picking Panel and then Full clears it.
- Eye width is the one Render field without Default. Its list has two values, so nothing is lost.
- During an Update the Update item no longer shows; pressing it then was refused, and Jobs shows the Update's progress.

## Validation

Capture Render before and after: the field layout, and the Eye width list with Panel chosen. The Upscale browser test checks the three parts of Render, their headings and field labels; the Eye width browser test checks the list with Panel chosen idle and during a run, and that picking Full saves nothing idle and keeps no choice in the run. Capture the status bar during a Rebuild and an Update before and after; the status bar Rebuild browser test checks both labels, their spinner and place.
