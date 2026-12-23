## Context

Each settings card draws its fields in a two-column grid (`.settings-grid`, or `.xrb-field-grid.inline` in Runtime General). Render's Adaptive FPS steppers had their own three-column grid (`.governor-steppers`); plugin switches in General shared one flex row (`.xrb-field-switches`); every other switch took a column.

## Decisions

- **One grid for compact fields.** `.xrb-compact-fields` is a grid inside one column: `repeat(auto-fit, minmax(min(100%, max(<cell minimum>, <a third of the column>)), 1fr))`. Auto-fit drops the unused third track, so two fields take half the column each and three a third each. The third is 1px short of an exact third, because a third that rounds up would leave room for two tracks only.
- **Wrap, never clip.** A cell is never narrower than `--xrb-compact-field-min` (96px: the widest On/Off switch label, Ambient sound, or stepper label, Rate step, fps, measured at 87px and 79px). A cell holding a switch with words of its own beside its track takes `--xrb-compact-field-sides-min` (120px: Camera with Orthographic measured at 114px). A narrower column wraps the last field onto the next line, keeping the cell width. At a 1000px window the Adaptive FPS steppers still sit three in a row, 97px each, as before.
- **Grouping is the section's choice, in order.** `packFields` takes the section's fields in their order with a `compact` flag (switch or number stepper) and groups each run of consecutive compact fields. A run of n fills ceil(n / 3) columns evenly, so four make two pairs and five make three and two; a lone compact field keeps its column. Fields never move past a dropdown, slider or text field, so a section reads in the order its declaration gives.
- **Fixed pairs stay explicit.** Debug's Overlay and Close button and Render's Adaptive FPS steppers use `CompactFields` directly; the steppers keep the `governor-steppers` class, which tests read.
- **Plugin settings pages are out of scope.** Their boolean settings are checkboxes spanning the row and their numbers carry help text, so they are not compact fields yet.

## Risks

- A plugin switch with long words of its own on both sides could need more than 120px; in a column that narrow it would overflow its cell. No switch in the panel today comes close.
