# Design

## Why the whole row answered

A `<label>` passes its own hover and clicks to the control it labels. `PropertyField` drew a boolean as a `label.ds-field-label` around its title, its switch and its hint, and the bare `Switch` was itself a `label.ds-switch` around the input and its words, so the pointer anywhere in the field lit the track (`:hover` reaches the labelled input) and a click anywhere toggled it. The stylesheet added `.ds-switch:hover input` and a pointer cursor on the whole `.ds-switch`, which lit the track from its words even where no label wrapped it.

## The component

`Switch` draws its wrapper as a `span`, and a boolean `PropertyField` is a `FormField as="div"`. The switch keeps its accessible name through `aria-label` (or `aria-labelledby` where a field title names it), and its words stay `aria-hidden`. The styles light the border and show the pointer cursor on `.ds-switch input:hover` only; the wrapper keeps the default cursor. Keyboard focus, Space, the disabled fade and the disabled default cursor are unchanged.

## Screens with their own row

Runtime's switches, the Debug overlay and Close button and the cursor's Dot sat in a full-width `span.settings-debug-switch` that carried the tooltip and centred the switch in a 36 pixel row. The class now goes on the switch's own wrapper through `wrapperClassName`, the tooltip through the switch's `hint`, and the rule keeps only the 36 pixel minimum height, so the switch, its words and the fields around it keep their place.
