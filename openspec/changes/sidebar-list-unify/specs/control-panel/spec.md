# Spec Delta

## MODIFIED Requirements

### Requirement: The project list has one even gap

The Apps, Plugins, Settings and Design left-side lists SHALL match the Apps reference: the card's inline inset above, beside and below the list; section labels inset to the card's content edge; and consistent label-to-first-item, item-to-item and inter-section gaps. Empty and add rows SHALL share the list inset. Each surface SHALL preserve its item content, header and interactions.

#### Scenario: Active and Archive match

- **WHEN** the user switches between Active and Archive
- **THEN** the space above the first item, beside the cards and below the last card or New project is the same in both

#### Scenario: Grouped lists with and without a header

- **WHEN** Apps, Plugins, Settings or a grouped Design case shows multiple sections
- **THEN** the first list element starts one inset below the header divider or the inside top edge, as applicable, and headings and cards use the same inset and spacing across pages

#### Scenario: Shared sidebar list example

- **WHEN** the user opens the Navigation examples in Design Main
- **THEN** the catalog shows the shared sidebar list with grouped item cards, selection, an empty row and an add row, without writing workspace state

### Requirement: Shared sidebar sizing and balanced footers

Hands and Debug SHALL share the 340-pixel tool sidebar default, independent of initial stacked layouts. All resizable sidebars SHALL clamp to the shared 270-pixel compact minimum while preserving independent tool widths. Tool sidebar footers SHALL keep their 16-pixel bottom inset. Left sidebar lists SHALL use their inline inset at the bottom, without extra trailing add-action margin.

#### Scenario: Minimum width and footer

- **WHEN** the Apps sidebar is resized smaller or ends with New project
- **THEN** it clamps at 270 pixels and its last button ends one list inset above the inside bottom edge
