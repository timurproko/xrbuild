# Proposal

## Why

The control panel's React blocks live in one file and cover only part of what the panel draws. Hand-written copies of icons, switches, state badges and number-with-slider rows stay beside them, so a look changes in one place and not in the others, and the design gallery keeps string copies of two React views.

## What Changes

- `ui/react/blocks.tsx` becomes the folder `ui/react/design-system/`: Button, IconButton, Icon, Input, Select, Checkbox, Radio, Switch (On/Off words, sides and a bare variant), NumberInput, Slider, NumberSlider, ColorField, Badge, Separator, Tooltip, Text, plus Field, Help, Glyph and the tab controls. Variants, sizes and tones are typed unions; controls take `value` or `defaultValue` like any input.
- A number with its slider is one grid class, `xrb-number-slider`, in the design system. The older row classes stay on the markup for scripts and tests.
- The panel's React areas use the primitives in place of inline icons, raw switch rows, state badges and the duplicate plugin glyph. The design gallery draws its sidebar lists and the publisher row from the panel's own components, so `sidebar-list.js` and `publisherAccessHtml` are gone.
- A boundary test keeps stores, features and controllers out of the design-system folder.
- The `/design` gallery shows every primitive's variants, sizes and states.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: the React primitives, their gallery cases and their import boundary.
