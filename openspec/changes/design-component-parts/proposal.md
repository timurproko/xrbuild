## Why

Ten patterns the panel's React views still drew as copied raw markup (a Dev server toggle, the Platform picker, log filters,
spinners, the run warning, Advanced blocks, rate stats, copy blocks, log rows and the media stage) had no React component, so
the Design library drew them as plain markup and each view kept its own copy.

## What Changes

- Add React components for them to `ui/design-system/components/`: `Toggle`, `Segmented`, `FilterChip`, `Spinner` (with
  `BusyMark`), `Alert`, `Disclosure`, `Stat`, `CodeBlock`, `Log` and `Media`, and a `hue` variant of `Slider`.
- Replace the hand copies in the workflow card, console drawer, plugin settings, progress dialog, header rates and the
  dialogs' spinners with them. Ids, classes and data attributes are unchanged.
- Each component's Design library page draws it, with every variant and state, instead of raw markup.

There is no visible change in the panel.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: the design system's React components cover the patterns the panel used to draw as raw markup.
