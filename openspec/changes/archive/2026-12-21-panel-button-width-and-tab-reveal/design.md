## Context

Updating uses the shared `--action-button-w` token (96 CSS px) through its Cancel action. Standard panel buttons otherwise default to intrinsic width, and Update recovery uses that default for Close and Retry. Runtime and Application already share `useFoldingTabs`, `Tabs` and `CollapseButton`; Runtime alone runs the tab reveal.

## Goals / Non-Goals

**Goals:** Use one shared minimum for standard panel actions and preserve narrow layouts. Use one expanded/collapsed tab implementation for Runtime and Application, including the reveal. Document both shared rules.

**Non-goals:** Change button heights, colors, copy, focus order, or action behavior; resize app content or the packaged prerequisite dialog; redesign settings cards, fields or their persistence.

## Decisions

- Use Cancel's existing token. Apply it in shared panel styling instead of copying widths into individual dialogs. The rule sets a floor, not a fixed width, so labels can grow.
- Preserve deliberately smaller controls: icon-only buttons, explicit small or compact variants, navigation tabs and menu items, and specialized field or inline controls such as dropdown triggers, steppers, swatches, chips and segmented choices. Use existing component semantics where possible instead of adding per-label exceptions.
- Let standard action rows wrap where they would otherwise clip. Check the Update recovery footer with its optional third action as well as Close and Retry on their own.
- If the change touches the reviewed prerequisite stylesheet bundle, preserve the packaged dialog's rendered geometry and verify the exact resource audit rather than relaxing it.
- Move the Runtime tab reveal into the shared folding-tabs implementation. Reuse its clip animation from both cards rather than duplicating it or replacing the settings fields. Keep the leading label stationary, existing expand height motion, reduced-motion bypass, and independent selection, order and collapse state. Retire the reveal when its strip is no longer active.

## Risks / Trade-offs

- A larger action can affect neighboring controls at narrow widths. Compare matched Chrome views and measure the footer and compact-control bounds.
- A broad selector can catch buttons that function as field or navigation controls. Validate real gallery specimens and panel surfaces rather than only testing the new selector.
- App and Runtime have different header actions and section contents. Preserve their existing geometry and DOM contracts rather than making one card own the other’s fields.

## Validation

Capture before and after in Chrome using an isolated panel, with the same theme, viewport and state. Open Update progress and a failed Update to compare Cancel, Close and Retry; check the optional Restart layout on a narrow viewport. Open Design Main and representative panel surfaces to verify a second standard action, a long label, an icon-only action and compact controls. Keep the existing Update behavior checks and run the hosted gate before targeted local test execution.

In the isolated Apps panel, expand and collapse Runtime and Application using the chevrons. Capture matching endpoint pictures and real-speed recordings; stills alone cannot show whether the reveal moves left to right. Measure leading-label alignment, the reveal’s hit regions and the reduced-motion state in Chrome. Check that selecting or reordering a tab in one group does not change the other.
