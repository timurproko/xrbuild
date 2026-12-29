## Context

The existing string form of `shownWhen` attaches configuration fields to a boolean destination switch. Runtime settings have no corresponding visibility rule. The normal form saves a full runtime settings payload, so dropping hidden fields from the form must not drop their values from that payload.

## Goals / Non-Goals

- Show a regular runtime field only when another runtime setting has the declared value.
- Update the form after an ordinary committed settings edit, on both pages that share it.
- Preserve the usual field layout, save behavior, and stored values.
- Do not change runtime behavior, packaging decisions, destination configuration, or plugin-specific manifests.

## Decisions

- On a runtime field, use `"shownWhen": { "key": "engine", "equals": "accelerated" }`. Require a different runtime field in the same manifest and a value valid for that field (including declared option values for a select). Keep the string shorthand for `config` and reject these declarations in `panelSettings`.
- Compare against the controller's effective value (saved value or manifest default) without coercion. The condition controls only rendering, not whether the controller or dependent value is effective at runtime.
- Filter controls inside their existing section runs and leave empty runs out. Render visible fields with the same shared select and switch. Recompute the render after a successful ordinary save; the existing failure path must not apply the condition on a failed save.
- Carry an absent control's existing effective value through the full settings payload, without inventing a value for an unset field. Retain the existing default elision and save path; do not make replacement writes into partial updates.

## Verification

- Exercise real manifest parsing, including refusal of missing or self references, invalid option values, and wrong declaration scopes. Keep the existing destination shorthand coverage.
- Use an isolated public fixture with two engine modes, a dependent boolean, and the normal panel. Select the matching mode, enable the switch, select the other mode, and return. Check presence, the switch's restored value and the workspace file. Check both shared settings surfaces without device or runtime setup.
- Use matching fixture views for the former unconditional control and the new visibility states. The fixture uses neutral labels; it is not the consumer plugin or a packaging check.
