# Proposal

## Why

Section headings in the Apps and Plugins sidebars, such as CORE and APPS, started 12 pixels in from the left edge of the cards below them. The Hands sidebar's group headings, such as SKELETON and HAND MESH, start at their cards' left edge, so the left-side lists looked indented next to it.

## What Changes

- Section headings in the shared sidebar list (Apps, Plugins, Settings and the Design gallery's scenario list) start at the left edge of their section's cards.
- Renaming an Apps section keeps the name's text where the heading drew it.
- The cards' own inner spacing, the gaps between headings and cards and the list's outer spacing stay as they were.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: where sidebar list section headings start.

## Impact

The control panel's shared design-system stylesheet, its design-system notes, the sidebar list browser test and the audited copy of the stylesheet used by the prerequisite setup view. No saved data, settings or markup change.
