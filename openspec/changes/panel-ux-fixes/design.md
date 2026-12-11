# Design

## Context and scope

The cumulative approved master checklist has 27 items. Later decisions replace equal-width grid tabs with main's layout, independent surface orders with shared position slots, and one-row fields with fixed half-row dropdowns followed by switches. PR outcomes and task groups follow the same grouped order; implementation follows the master's explicit priority overrides.

## Decisions

1. Keep the existing shared preset, field, switch, floating-menu and tab primitives. Controller settings use one context-appropriate header preset action and ordinary LEFT/RIGHT sections, not duplicate content selectors.
2. Platform declarations own a small slot mapping table. One saved platformSlots array orders positions on all surfaces; desktop and headset pair with themselves and the alternative slot maps Browser on Run to Station on Build. Unmapped choices follow mapped choices in declaration order. Migrate from platformOrders.run, then legacy platformOrder, then default, without writes on read; explicit saves replace obsolete order arrays.
3. Native dragging retains main's image, dimming and insertion classes. Shared horizontal geometry accepts pointer x anywhere. Drop moves DOM/state synchronously, clears drag state, preserves selection/focus/field identity and queues a layout-only revisioned save. A failed latest save restores the one confirmed slot order everywhere, never an unconfirmed earlier drag. Late catalogue reads must not replace newer slot state.
4. Main's segmented CSS and direct labels remain unchanged. For a slot with differing Run/Build labels, await fonts, measure their natural button font/padding off-screen, round the larger width up and apply only inline min-width. Cache metrics and invalidate on font/zoom changes. Desktop and Headset retain natural dimensions; no content measurement spans or grid layout.
5. Project tools uses the existing more-vertical glyph, same trigger semantics and end-aligned shared floating placement as presets. Its first item opens the relevant folder except on Publish; manifest-less projects retain folder access. Only project/package actions use silent feedback, retaining error reporting and plugin-folder status behavior.
6. Add the approved public run declaration to the plugin API with typed scalar/multiple-choice/boolean controls, ordered options, defaults, visibility, summary, preset/development flags and supported-tool capabilities. Built-in Browser/Desktop use the same shape; the headset plugin owns its declaration. Legacy plugins retain the established fallback, with no new runtime capabilities.
7. A single effective-value projection drives Run fields, modal, tags, preset save/apply/defaults/comparison and execution/package inputs. Preserve inactive preferences, normalize unavailable provider/monitor choices consistently, and keep Dev server outside preset data and Custom comparison. Avoid separate platform chip lists or a second modal schema.
8. The shared renderer puts dropdowns in fixed standard half-row columns and all switches on a subsequent left-packed line, in Run and the modal. Conditional fields leave no placeholder. Pending-save indicators stop when the save settles, not because unrelated catalogue work is idle; diagnose the observed Input spinner with a held-response regression before changing it.
9. Boolean summaries emit the declared label only when visible and true; false/hidden values emit no tag. Enumeration tags use the actual selected label. A derived inverse boolean such as 3D is not a separate selected value.
10. Headset Play remains unsupported, disabled with an explanation and refused before preparation/jobs. Headset Build exposes RUN and conditional mapping tabs while retaining Embedded and one clean header action. Debug capability reflects existing native host/channel support only; Publish has no lower settings card.
11. Headset Start in uses headset.startMode, immersive or framed, absent immersive. Save it in presets[].headset.startMode, app.json headset.startMode and request run.headset.startMode. Extend the run-settings type, leaving HeadsetInputs input-only. This stream owns declaration/UI/preset/tag preservation, not APK/runtime behavior.
12. Controller presets and per-app Custom mappings retain lazy, lossless migration. Every assignable mapping menu starts with None; System stays reserved. Group related controls, link rows/shapes by control identity without connector lines, and use same-control toggling plus subtle own-colour hover/focus/open fill.

13. Reuse the existing conditional feature-settings tab mechanism for every platform through declared effective-input conditions. LEFT/RIGHT require Controllers just as MOUSE/HANDS require their inputs. Recompute immediately on field and selected Build-preset changes; hiding the active tab selects and remembers RUN, while failed saves restore visibility with the value. Report the exact previously failing case, not only the already-working Hands-only screenshot.

## Risks and verification

- Restricted drawing assets remain local and uncommitted pending a separate publication-policy decision; truthful provenance and integrity gates are not weakened.
- Effective-state disagreement is checked per platform: tab fields equal modal fields and preset keys minus development-only parameters, and tags equal visible selections after edits and platform switches.
- Shared-slot concurrency is checked with held writes, quick cross-surface drags, stale reads, failed saves, reloads, no-op drops and Escape cleanup.
- Segment acceptance requires equal paired widths/control totals, main's 36px height and 6px/12px padding, natural unaffected widths and centred direct labels. Stop rather than publish a visual regression.
- Targeted browser fixtures do not replace fresh inspection on the isolated panel at port 5193. Never interact with the other developer panel or start physical/runtime/signing/recording work.
- Older broad timing failures remain reported until their actual failing context passes; an isolated rerun is not a green combined certification.

## Progress and migration

Each PR checkbox remains unchecked until its exact latest requirement is committed, pushed and visible on the isolated panel. Coded-but-unverified work is explicitly labelled. The final declaration engine, field layout and start-mode UI are still pending; the plan is not a completion claim. Public API inventory and documentation updates land with implementation, and legacy records are never rewritten solely by being read.
