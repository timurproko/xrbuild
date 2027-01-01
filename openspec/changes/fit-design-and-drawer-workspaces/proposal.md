# Fit Design and the open console drawer in narrow windows

## Why

Below 758 px the Design section still keeps its component list beside the page and scrolls sideways, while Apps, Settings, Plugins and Debug Tests stack. On those stacked pages, opening the console drawer (Jobs, Logs, Debug or Recordings) collapses the sidebar's grid row, so the content starts behind the sidebar and the two overlap.

## What changes

- Design uses the existing stackable workspace, so its list sits above the page below 758 px and the page no longer scrolls sideways.
- Stacked workspace rows take their content's height, so the sidebar ends above the content with the drawer open as well as closed.

## Capabilities

### Modified Capabilities

- `control-panel`: extend the narrow-window requirement to Design and to stacked pages with the console drawer open.

## Impact

Design section markup, the shared stackable workspace rule and its layout documentation, and the narrow-window and Design layout browser tests. No stored setting, route or native runtime changes.
