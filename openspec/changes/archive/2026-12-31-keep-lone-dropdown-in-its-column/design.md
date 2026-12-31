# Design

## Remove the rule, not override it

The full-width lone dropdown came from one selector in the design system's stylesheet: a `.ds-field-label` that is the
odd last cell of a `.ds-grid[data-columns="2"]` and holds a bare `.dropdown` spanned `grid-column: 1 / -1`. Removing
that selector returns every such cell to the grid's ordinary placement, one column, which is what every other dropdown
already gets from `.ds-grid`. No new rule or class is added, and nothing else in the stylesheet read the removed one.

## Where it reached

The selector matched three dropdowns in the app: Debug Tests' App (every test that picks an app), Debug Tests'
Installed Windows app, and Desktop Render's Eye width. Each takes one column again. Fields with a status beside them
(App AI's Key storage) and dropdowns with actions beside them never matched and do not change.

## Narrow windows

A grid that shows one column, such as General's Output and Input in a narrow window, still draws each dropdown as wide as
the grid, because the column is the whole grid; the removed selector only ever applied to two-column grids. Two-column
grids keep two columns at every window width, as they did before the removed rule, so a lone dropdown there is as wide
as its paired neighbours.

## Spec

The requirement "A dropdown alone on its row fills it" is removed. The requirement that switches and number steppers
share a settings column already says every dropdown keeps a column of its own; it gains a scenario naming the lone
dropdown, so the earlier reading does not come back.
