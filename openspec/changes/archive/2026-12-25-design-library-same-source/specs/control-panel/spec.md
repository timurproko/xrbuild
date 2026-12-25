## MODIFIED Requirements

### Requirement: Design is a component library

`/design` SHALL be one component library of 80 pages with a sidebar tab per section: Tokens (one group, no heading), Components (Actions, Forms, Navigation, Overlays, Feedback, Layout, Data) and Samples (Modals, Settings, Apps, Hands, Shell). Each page SHALL be named in one or two words, and no file, label or heading SHALL contain the word "React". Rows SHALL be compact and show the name only. Every page SHALL be one file registered in one list that the sidebar and the tests read.

#### Scenario: Names only
- **WHEN** the sidebar is displayed
- **THEN** its Tokens, Components and Samples tabs each list only their own pages under their groups, with names of one or two words and no tag

### Requirement: A library page shows one component and is addressed by its id

Each library page SHALL show its group, its name, a one-line description, where it is used, one tile with a short label for each variant, and a Usage block with the component's import drawn by the component itself. A page SHALL be addressed as `/design?page=<id>` and open on its section's tab, and an old `/design?case=<case>` link SHALL open the nearest page.

#### Scenario: Open a page
- **WHEN** the person opens `/design?page=tabs`
- **THEN** the Tabs page is shown on the Components tab, selected in the sidebar, with a tile for each tab variant and its Usage block

#### Scenario: Old case link
- **WHEN** the person opens `/design?case=dialogs&state=progress`
- **THEN** the Job progress page is shown

### Requirement: The library search is the Apps search bar

The library sidebar's search SHALL behave as the Apps search: a search button opens the field, the close button or Escape closes it, and Enter opens the first match and closes it. While a query is set, the sidebar SHALL list only the matching pages of every section under their groups, and say so when none match.

#### Scenario: Search and open
- **WHEN** the person opens the search, types `slider` and presses Enter
- **THEN** the Slider page opens on the Components tab and the search closes

#### Scenario: Search across sections
- **WHEN** the person types `dialog`
- **THEN** the sidebar lists Dialog and Progress dialog under Overlays, and Ask dialog and Error dialog under Modals

## ADDED Requirements

### Requirement: Library pages render the app's own source

Every library page SHALL render the source the app is built on, never a copy of its markup: a Components page draws the design-system components it documents, and a Samples page draws an app view or modal with the call the app makes and sample data. A part of the design system that app views draw SHALL be a component or a component prop the views and the page share. The pages SHALL be type-checked against what they import.

#### Scenario: Controller map follows the Controllers tab
- **WHEN** the person opens the Controller map page
- **THEN** it shows a headset app's Display card Controllers section with Left and Right tabs and one controller at a time, as Apps does, with no controller header band

#### Scenario: A component changes
- **WHEN** a design-system component's markup or props change
- **THEN** the app views and the library page that use it show the change together, and a page that no longer fits the props fails the type check

### Requirement: Samples show each distinct view once

Samples SHALL hold one page per distinct app view or modal, and a variation of the same view SHALL be a tile of its page, not another page.

#### Scenario: Ask dialog sample
- **WHEN** the person opens the Ask dialog page
- **THEN** each tile shows the dialog opened by the code the app runs for it: the confirmation, danger, typed value, address and message forms of `ask()`, and the console's confirm

### Requirement: The library holds every component and token once

Every component that the design system's component and composite modules export SHALL be imported by the Usage of at least one Components page; a second name for the same component counts with the name it repeats. Every custom property that a `:root` rule of the loaded stylesheets declares SHALL be listed on exactly one Tokens page.

#### Scenario: A new component has no page
- **WHEN** a component is added to the design system's exports without a page whose Usage imports it
- **THEN** the library's browser test fails naming the component

#### Scenario: A new token
- **WHEN** a token is declared in `design-system.css`
- **THEN** it appears on exactly one Tokens page without a page edit

### Requirement: Library frames keep browser storage to themselves

A library fixture document SHALL keep browser storage in that document, starting empty, so a frame neither reads nor changes the tabs, folds and orders the person saved in the panel. Frames SHALL still show the panel's theme.

#### Scenario: A tile picks a tab
- **WHEN** the Controller map page's Right tile selects its Right tab
- **THEN** the panel's saved Controllers hand is unchanged, and the Left tile still shows Left
