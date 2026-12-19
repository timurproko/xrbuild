# Proposal

## Why

Smoothing and Constraints each work, but a preset can hold only one correction at a time, so a person cannot use both. Constraints is meant to follow Smoothing, so the Layers tab must let both run together.

## What Changes

- A preset's correction becomes an ordered list of skeleton layers, each with an enabled flag and its own settings (format version 2). A version 1 preset reads as one layer.
- Smoothing and Constraints run in a fixed order, Smoothing then Constraints, and share one 2 ms processing allowance per frame.
- Add layer: the Filters group becomes Skeleton (Smoothing, Constraints), then a separator, then Hand mesh. Picking a skeleton layer adds its card beside the others, an added layer is greyed in the picker, and each card removes itself.
- Display: the corrected skeleton row takes the name of the last enabled skeleton layer. A Joint axes checkbox, offered while Constraints runs, draws each joint's frame as short axes in the Hands preview only.
- The Apps Hands dialog's Layers tab works the same way.
- Build and Publish keep leaving correction out; the Build report names every omitted layer.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hands-module`: Layers tab picker and cards, Display row, Joint axes.
- `hand-postprocessing`: per-preset correction format, live delivery of a layer list, Build omission.
- `hand-input`: layers share one allowance and run in a fixed order.

## Impact

Preset files keep reading; a file is rewritten as version 2 only when its correction is edited. The live correction descriptor sent to the runtime becomes a list of layers, so a packaged or running older runtime shows the existing rebuild guidance. Module ids, settings and settings versions do not change.
