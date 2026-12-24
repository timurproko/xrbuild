# Proposal

## Why

The panel's tab strips, folding cards, list rows, layout arrangements and root-mount code were copied by hand in several views, so each look and behavior changed in one place and not the others.

## What Changes

- One `Tabs` component draws the workflow card's tabs, the sidebar's Active and Archive tabs and the console's status-bar tabs, with icons, counts, an overflow slot, trailing actions and drag reordering.
- `Card`, `CardHeading`, `Collapsible` and `Item` replace the card, folding-section and list-row copies in the workflow, settings and console views.
- `Stack`, `Flex`, `Grid`, `Panel`, `Section`, `Header`, `Sidebar`, `Toolbar`, `ScrollArea`, `SplitPane` and `ResizablePanel` draw the layouts pages repeat; the settings grid's rules move into `design-system.css`.
- `useStoredFlag` and `useStoredValue` in `ui/shared/storage.ts` replace the separate storage reads of the folds and the Hands page; `createRootMount` in `ui/shared/mount.tsx` replaces the root-mount code of five views.
- The Design gallery gains a Layout group of states for each.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: the React tab strip, cards, list rows, layout components, storage hook, mount helper and their gallery states.
