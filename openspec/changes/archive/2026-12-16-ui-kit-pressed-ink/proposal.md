# Proposal

## Why

A held Glass Button can brighten until its white label or icon becomes unreadable. In the panel, numeric settings intended for continuous adjustment show only a stepper, with no way for apps to request a slider.

## What Changes

- Add an optional `UiKitTheme.colors.onCapPressed` that falls back to the existing cap glyph ink.
- Blend a Button's cap label or icon toward its pressed ink with press travel; restore its normal ink on release, cancellation or disable without changing input behavior.
- Give the built-in Glass theme dark grey pressed ink on its light face. Preserve non-white accents' existing ink unless a contrasting pressed ink is selected, and check contrast against the rendered face.
- Let apps opt a bounded numeric App setting into a shared panel slider with an adjacent readout and optional unit. Keep number steppers by default and reuse the existing saved and live settings paths.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ui-kit-themes`: Button cap glyphs can use a separate pressed ink that follows the press and return animation.
- `app-settings`: Numeric declarations can opt into a slider without changing the setting's value or lifecycle.

## Impact

The standalone runtime owns the Button visuals and the numerical declaration contract; the control panel owns the generated App slider. No app-specific edits, dependencies or new settings transport are needed. Focused tests cover both items, with matching before/after captures on a disposable UI Kit showcase page.
