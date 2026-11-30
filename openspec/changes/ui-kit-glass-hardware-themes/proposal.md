# Proposal

## Why

UI Kit offers Default and Accent. Spatial apps also need a visionOS-like frosted glass style, and a style that reads
as real panel hardware with lights, without changing any control's targets, layout or interaction.

## What Changes

- New built-in theme **Glass**: clear, blurred glass bodies that neutralise the colour behind them, with a bright
  silhouette edge and soft contact shadows; recessed dark channels for sliders, switches and tabs; white knobs flush
  in their channels; a visionOS tab bar (only the selected tab is highlighted); a frosted dialog sheet.
- New built-in theme **Hardware**: dark machined housings with cyan lights built in: square keys in lit bezels, a
  switch housing with a state strip, keys with bottom light strips, a knob with a light pointer and radial lit ticks,
  a bare rail with a block thumb carrying a light slot.
- Controls are built with physical materials (rendering as before with their extensions off), and a theme recipe may
  attach a shader hook; switching themes carries the hook with its recipe.
- Disabled controls turn their lights out in every theme (emission fades with the disabled look); status lines take
  the theme's muted colour.
- Round Button icons are 90 % of their former size, stroked as wide as the theme's dial pointer, in every theme.
- The UI Kit app offers Glass and Hardware in its Theme setting and shows Glass on a frosted window in a neutral
  room and Hardware on a machined plate; in development `?theme=` previews a style in a browser.
- Accent exposes its colour: component libraries gain colour parameters (lowercase `#rrggbb`) and parameters shown
  only while sibling parameters have given values; app Settings edits colours with the shared colour picker, and UI
  Kit's **Accent color** (shown only for Accent) rebuilds Accent around that colour, live during a run.
- Control panel: the run dot on an app item moves to its top-right corner, and the app Settings field "Hand preset"
  is renamed "Preset" (it sits under the Hands heading).

## Capabilities

### Modified Capabilities

- `ui-kit-themes`: Glass and Hardware built-ins, disabled lights, round icon size, adjustable Accent colour.
- `app-library-parameters`: colour and conditional parameters.
- `control-panel`: app item run dot position and the Preset label.
