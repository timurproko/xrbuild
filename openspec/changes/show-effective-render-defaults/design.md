# Design

## Render values and Quality

### Context

The panel stores sparse `rendering` choices. The runtime merges them with its authored options and, where applicable, the active quality profile and legacy `resolutionScale`. The panel currently duplicates two profile values, labels other unset fields with guesses, and treats Auto as an unconditional reset. The live endpoint only sends settings to the app; the panel does not currently receive the app's baseline.

### Goals / Non-Goals

- Use one checked rendering model for labels, matching, and the settings projected to the runtime. Never derive settings by executing workspace code just to show a selected app.
- Keep preset intent, individual edits, and app defaults distinct. Retain the current headset and read-only boundaries.
- Display configured rendering modes and scale, not device-specific sample counts or whether a particular draw uses the effect. Do not alter app-owned post-processing.

### Decisions

1. **Compare complete preset recipes.** Reuse the runtime's AO/scale profiles: Low = Off / Auto / 75%, Medium = Half / MSAA 2x / 100%, High = Full / MSAA 4x / 125%. Match all three displayed values, regardless of provenance; a partial or nonmatching tuple shows Custom. Custom is display-only, not a write action. Auto describes the actual adaptive anti-aliasing mode, not a reset token. Known nonstandard app scales can display as inherited-only values without expanding the supported override range.
2. **Resolve rather than guess.** For idle projects, support an optional validated per-app Render defaults declaration in the manifest; explicitly declared fields are also used as the app baseline for panel-managed launch/delivery, so the picker does not merely advertise a different value. For undeclared fields in an active managed run, accept its bounded runtime report of the authored baseline, resolved without panel overrides, including the legacy scale and inputs needed to evaluate a legacy quality-only choice. Scope reports to the current project/run using the existing managed context; discard them on stop/replacement, and do not accept icon or unmanaged page reports. Do not cache a stale run as an idle default. An unknown field has no selected option and uses a neutral placeholder with an accessible explanation.
3. **Keep writes sparse and atomic.** Persist a named complete-preset selection separately from legacy `rendering.quality`. A preset pick sets that selection and clears the individual rendering overrides in one change; individual edits then take precedence over the preset. Picking the inherited value uses a field reset, never a new stored copy, except that existing explicit choices are not silently reclassified merely because they happen to match. Use an explicit clear in the patch format and allow Auto as a real override if the inherited mode differs or is unknown. A single Reset rendering action clears both kinds of user choice. In a running app the same actions affect only its existing temporary settings scope.
4. **Project at the boundary.** Use explicit overrides over a selected preset recipe over declared app defaults. Project that combination into the existing rendering launch parameters, page metadata, and current-run update response; keep the sparse intent in the app manifest or run state. The runtime can still fill unprovided fields from its own options. Existing `rendering.quality` without a complete-preset selection retains legacy precedence (including an authored explicit AO or scale), so merely opening the tab never changes rendering or rewrites settings.
5. **Use the shared picker.** Render inherited values like ordinary selections and keep unknown and Custom states non-actionable. Scan other panel pickers for equivalent wording; do not relabel unrelated controls that genuinely represent automatic behavior.

### Risks / Trade-offs

- A legacy app without idle declarations may not expose some values until a compatible runtime reports them. Show no invented value; one app's reports must never affect another app.
- Storing expanded preset values would freeze inheritance and make reapplication ambiguous. Expand only in the runtime and delivery projection, not in the saved user choices.
- An existing app with legacy Medium selected may not match the new complete Medium recipe. It remains unchanged and is displayed as Custom if it does not match; the first explicit preset pick applies the recipe.

### Migration Plan

No bulk manifest rewrite. An app can optionally declare its defaults for idle display. Existing settings remain active until edited. Document persisted and temporary scopes, the recipes, and Reset rendering. Capture before/after proof on a disposable panel with fixture projects on a fresh loopback port and task-local scratch; leave the person's existing panel untouched.

## Run summary and workspace presets

### Context

The lower RUN section uses `runSummaryChips` and a second selector; the adjustment dialog also mounts the preset management menu. The revisioned Run preset store currently normalizes owner-qualified parameter records; only the last chosen matching preset counts, and Dev server is outside preset storage. Mouse, Hands, Debug, Render and UI Kit already have app-scoped storage with different owners and existing write guards.

### Decisions

1. **One menu, one read-only summary.** Keep preset management in the top Run card's sliders menu, remove the lower dropdown and the adjustment dialog's duplicate menu, and keep the dialog's field editing. Build the lower table from the same effective Run model as the upper card. Show the Preset and Platform rows and one row per applicable Run field, in declaration order. Use full option labels, comma-separated input names (None when empty), explicit On/Off for switches, and wrapping rather than compressed chips. Preserve shared chip behavior outside Run and the existing Run/Build/Publish platform separation.
2. **Capture a checked snapshot, not an entire manifest.** Extend the revisioned preset record with an optional settings snapshot, separate from the existing declaration-owned parameter record. Capture Run's owning platform, checked fields and Dev server; Mouse cursor style including Ring Dot and scale; the app's Hands selection; Debug selection, enable/overlay and Close button settings; sparse Render intent from the first outcome; and the UI Kit parameter choices admitted by the target's component schema. The Apps tab is out of scope: do not read or write its app-defined values or defaults. Do not copy workspace Hands/Debug preset bodies, transient live overrides, hidden credentials, or unrelated settings. Keep plugin parameters bound to their declarations and respect unsupported values, platform readiness and read-only project boundaries rather than bypassing them. Dev server remains a local launch preference, never a build or publication input.
3. **Apply via existing owners.** Resolve the selected record's owning platform before applying its values, use the normal Run platform switch when necessary, and never route a record to a different owner. Keep Build's chosen platform independent. Validate the target's supported settings, use existing manifest/personal preference writers and run locks, and do not claim a match for a failed or partial write. For new snapshots, include explicit inheritance markers so applying a captured unset choice clears a target override rather than leaking it into the preset. Reset to defaults uses the same included settings boundary and does not change unrelated App values. Use ordinary build and publish projection for the supported saved settings; no new native/device behavior.
4. **Match by values, not the last click.** Compare current supported saved values for the active Run owner against all saved presets. Prefer the last chosen one if it still matches, otherwise the first match in workspace order; show Custom only when none match. Ignore App-tab values, transient runtime edits and fields that the applicable legacy record did not capture. Deleting a preset never edits project settings; the next matching preset (if any) wins. Saving/overwriting stays explicit and revision-protected.

### Migration and verification

Read older records without rewriting the store. A missing preset field leaves the target's current value unchanged and is not part of match comparison; a captured empty selection or inheritance marker is an intentional restore. Keep unavailable-owner records readable and do not auto-apply them. Persist the expanded snapshot only on explicit save or overwrite. Test full labelled/wrapping rows, top-only management, all six groups across save/apply/reload, legacy behavior, Custom transitions, and excluded App settings. Capture separate before/after screenshots on the disposable panel.
