## Why

Three shared controls look or sit differently from their neighbours. An open dropdown list starts at its trigger's left edge, and where that would run past the window it slides left only as far as the window needs. It then sits at an offset matching neither edge of the trigger, and since only the window is checked, a pill at a card's right edge, such as Build's Embedded pill, opens a list that runs past the card. The Platform tabs are 36 pixels tall while an input or dropdown is a field's height, so a row of tabs is shorter than a row of fields and Build's button sits higher than Publish's when both tabs show two rows. A header Play that waits while the panel reloads is only aria-disabled, so it keeps its blue and still takes the hover fill, unlike the disabled Pause beside it.

## What Changes

- An open dropdown list lines up with its trigger's left edge; where that would cross the card or panel around it or the window, it lines up with the trigger's right edge instead.
- A list too wide for either alignment still keeps inside the window, as now.
- Dropdowns that ask for end alignment try the right edge first.
- Segmented tabs in a labeled field are as tall as an input or dropdown, so every labeled row takes one height, and the package mode pill and toggles beside the Platform tabs stay centred on them.
- A header run button that cannot act, disabled or aria-disabled while the panel reloads, is the grey of a disabled button, with no hover or press fill and no pointer cursor, and keeps its tooltip.

## Capabilities

### Modified Capabilities

- `control-panel`: Dropdown lists line up with one edge of their trigger inside the card or panel they belong to; labeled rows share one height; a waiting header run button is grey and inert.

## Impact

The shared dropdown's list placement changes for every dropdown. List width, one-line options, vertical placement, keyboard use and choosing are unchanged. Segmented tabs inside a labeled field grow from 36 pixels to a field's height on Run, Build and Debug Tests; segmented controls outside a field keep their size. Every header run button (Apps, Hands, Debug Tests) that is disabled or waiting looks and behaves the same; an enabled one is unchanged.
