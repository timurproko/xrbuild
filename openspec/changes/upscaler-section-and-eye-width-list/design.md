## Context

Render's model (`renderModel`) builds every Render dropdown. A field chosen over its preset or app gets a Default entry that clears the choice. During a run, an edit goes through `patchRenderIntent`, which drops a choice equal to the value the field would otherwise have. While no app runs, an edit is written into the app's saved Run values as it is, so a value equal to that inherited value is still saved.

Adaptive FPS is a `settings-subgroup` section with an `xrb-section-label` heading and the `xrb-section-divider` line above it.

## Goals / Non-Goals

**Goals:** Eye width lists only Full and Panel; returning it to its inherited value leaves no choice behind, idle or running; Upscale and Upscaler form their own section, labelled Upscaler, with fields named Resolution and Type.

**Non-goals:** Change the Default entry of the other Render fields, any saved key, Run preset format, launch parameter, packaged value or runtime behavior.

## Decisions

- Eye width has two values, and one of them is always the inherited one. Once picking it clears the choice, Default adds nothing, so Eye width does not offer it.
- The idle save of Eye width works out the next choice with `patchRenderIntent`, over the app's own choices with the saved group on top unless the group names a preset, the way the panel reads them for display. The other fields keep their idle save as it is.
- The Render model returns the two upscale dropdowns as `upscaler`, and the Render section draws them in an Upscaler section with the same classes as Adaptive FPS, so it gets the same heading, spacing and divider.

## Risks / Trade-offs

- An app that already saved Eye width Full keeps that saved Full. It shows Full, as before, and picking Panel and then Full clears it.
- Eye width is the one Render field without Default. Its list has two values, so nothing is lost.

## Validation

Capture Render before and after: the field layout, and the Eye width list with Panel chosen. The Upscale browser test checks the three parts of Render, their headings and field labels; the Eye width browser test checks the list with Panel chosen idle and during a run, and that picking Full saves nothing idle and keeps no choice in the run.
