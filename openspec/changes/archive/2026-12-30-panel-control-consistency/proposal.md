## Why

Several shared controls move, grow or look different from their neighbours. Switching tabs eases a card to its new height, but folding or unfolding the Runtime or App card with its chevron makes the card jump while only the column around it eases. While a dropdown saves its choice, such as Build's Embedded or Published pill, its spinner joins the chevron and the pill grows wider. An open dropdown list slides left only as far as the window needs, so it can match neither edge of its trigger, and a pill at a card's right edge opens a list that runs past the card. The Platform tabs are 36 pixels tall while an input or dropdown is a field's height, so Build's button sits higher than Publish's when both tabs show two rows. A header Play that waits while the panel reloads keeps its blue and still takes the hover fill, unlike the disabled Pause beside it. The control-panel spec also still places a Fullscreen toggle beside Embedded on Build, while Build takes Fullscreen from General.

## What Changes

- Folding or unfolding the Runtime or App card eases that card itself with the shared tab height transition, so the cards below follow its edge, and reduced motion lands at once.
- The Build Fullscreen requirement describes what Build shows: Fullscreen in General, the same saved Run value Run and Publish show, and no toggle of its own beside the package mode.
- While a dropdown saves its choice, the spinner takes the chevron's place in the same spot, so the dropdown keeps its width; the chevron comes back when the save ends.
- An open dropdown list lines up with its trigger's left edge; where that would cross the card or panel around it or the window, it lines up with the trigger's right edge instead. A list too wide for either alignment still keeps inside the window, and dropdowns that ask for end alignment try the right edge first.
- Segmented tabs in a labeled field are as tall as an input or dropdown, so every labeled row takes one height, and the package mode pill and toggles beside the Platform tabs stay centred on them.
- A header run button that cannot act, disabled or aria-disabled while the panel reloads, is the grey of a disabled button, with no hover or press fill and no pointer cursor, and keeps its tooltip.

## Capabilities

### Modified Capabilities

- `control-panel`: The shared tab-block motion covers the Runtime and App card folds, Build's Fullscreen requirement names General instead of a toggle beside Embedded, a saving dropdown keeps its width, dropdown lists line up with one edge of their trigger inside the card or panel they belong to, labeled rows share one height, and a waiting header run button is grey and inert.

## Impact

The settings cards' fold call passes its own card to the existing height transition. The shared dropdown's busy style moves its spinner into the chevron's place, and its list placement changes for every dropdown; list width, one-line options, vertical placement, keyboard use and choosing are unchanged. Segmented tabs inside a labeled field grow from 36 pixels to a field's height on Run, Build and Debug Tests; segmented controls outside a field keep their size. Every header run button (Apps, Hands, Debug Tests) that is disabled or waiting looks and behaves the same; an enabled one is unchanged. Saved folds, tab order, the Run, Build and Publish switch and package builds do not change.
