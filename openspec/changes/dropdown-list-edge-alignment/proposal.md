## Why

An open dropdown list starts at its trigger's left edge, and where that would run past the window it slides left only as far as the window needs. It then sits at an offset matching neither edge of the trigger, and since only the window is checked, a pill at a card's right edge, such as Build's Embedded pill, opens a list that runs past the card.

## What Changes

- An open dropdown list lines up with its trigger's left edge; where that would cross the card or panel around it or the window, it lines up with the trigger's right edge instead.
- A list too wide for either alignment still keeps inside the window, as now.
- Dropdowns that ask for end alignment try the right edge first.

## Capabilities

### Modified Capabilities

- `control-panel`: Dropdown lists line up with one edge of their trigger inside the card or panel they belong to.

## Impact

The shared dropdown's list placement changes for every dropdown. List width, one-line options, vertical placement, keyboard use and choosing are unchanged.
