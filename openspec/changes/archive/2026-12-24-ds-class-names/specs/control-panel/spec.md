## MODIFIED Requirements

### Requirement: A React tab strip can opt into tab reordering

A tab strip inside a React root and marked `data-react-enhance` SHALL be enhanced by `installTabs`, which sets `draggable` on its tabs, moves them when a person reorders them and fires `ds-tabs-reordered`. The design-system `Tabs` component SHALL put the saved order back when a redraw adds or removes a tab, and a page whose sections follow the order SHALL redraw on that event.

#### Scenario: A person reorders React-drawn tabs

- **WHEN** a person drags a tab of a strip marked `data-react-enhance` to a new place
- **THEN** the strip fires `ds-tabs-reordered` and the tabs, and any sections that follow them, stay in the saved order


### Requirement: One tab strip draws every React tab bar

The design-system `Tabs` component SHALL draw the workflow card's tabs, the sidebar's Active and Archive tabs and the console's status-bar tabs, with optional icons, counts, status dots, an overflow slot, trailing actions and drag reordering, keeping each bar's ids, classes and data attributes.

#### Scenario: Tabs with counts and icons
- **WHEN** a strip's tabs carry a count or an icon
- **THEN** the tab draws the count in `ds-tab-count` and the icon in `ds-tab-icon` beside `ds-tab-label`, and an icon tab keeps its label as its accessible name

#### Scenario: The console strip keeps its own look
- **WHEN** the status bar draws the Jobs, Logs and Debug tabs
- **THEN** the strip keeps its `ds-console-tabs` class, its shared saved order and each tab's `activity-<id>-tab` id

