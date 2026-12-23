## ADDED Requirements

### Requirement: One tab strip draws every React tab bar

The design-system `Tabs` component SHALL draw the workflow card's tabs, the sidebar's Active and Archive tabs and the console's status-bar tabs, with optional icons, counts, status dots, an overflow slot, trailing actions and drag reordering, keeping each bar's ids, classes and data attributes.

#### Scenario: Tabs with counts and icons
- **WHEN** a strip's tabs carry a count or an icon
- **THEN** the tab draws the count in `xrb-tab-count` and the icon in `xrb-tab-icon` beside `xrb-tab-label`, and an icon tab keeps its label as its accessible name

#### Scenario: The console strip keeps its own look
- **WHEN** the status bar draws the Jobs, Logs and Debug tabs
- **THEN** the strip keeps its `xrb-console-tabs` class, its shared saved order and each tab's `activity-<id>-tab` id

### Requirement: Cards, collapsible sections and list rows are shared components

The design-system `Card`, `CardHeading`, `Collapsible` and `Item` components SHALL draw the settings and workflow cards' surface, heading row, folding section and list rows. A fold SHALL be kept in browser storage by one hook, `useStoredFlag` (or `useStoredValue` for a string), built on `readStored` and `writeStored`.

#### Scenario: A section folds
- **WHEN** a person presses the chevron of a Builds or Live section
- **THEN** the section's body hides, `data-collapsed` and `aria-expanded` follow, and the choice is still there after a reload

#### Scenario: A list row
- **WHEN** the workflow card lists a build or the console lists a job
- **THEN** the row is an `Item` with its stripe, title, detail, value, note and body in the shared structure

### Requirement: Layout components compose pages

The design-system folder SHALL offer `Stack`, `Flex`, `Grid`, `Panel`, `Section`, `Header`, `Sidebar`, `Toolbar`, `ScrollArea`, `SplitPane` and `ResizablePanel`, each drawing a class the shared stylesheet lays out. Pages SHALL compose them and keep no layout rules of their own for them: the settings grid's rules live in `design-system.css`.

#### Scenario: A page draws a layout
- **WHEN** the Hands page draws its header, viewer, splitter and side panel
- **THEN** it composes `Header`, `Panel` and `SplitPane`, and keeps the ids and classes its controllers and styles read

### Requirement: One mount helper draws a React root

`createRootMount` in `ui/react/mount.tsx` SHALL make one React root for a host element, keep it while the same host is shown again, draw before it returns and remove it, with its `data-react-root` mark when asked.

#### Scenario: A view is shown again
- **WHEN** the workflow card, settings card, sidebar recovery, header rates or a page menu is shown again in the same host
- **THEN** its root is kept and only its model changes

### Requirement: The design gallery shows the layout components

The Design gallery's React blocks case SHALL include a state for the tab strips, for cards, collapsible sections and list rows, for the layout components and for the split pane and resizable panel.

#### Scenario: Open the layout states
- **WHEN** the person opens the Layout group of the React blocks case in `/design`
- **THEN** each of those components shows its variants and works
