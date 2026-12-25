## REMOVED Requirements

### Requirement: The design gallery shows the workflow card's states

**Reason**: Design is a component library of pages, not cases. The Workflow card page replaces the case.

**Migration**: The Workflow card page draws each state as a variant tile.

### Requirement: The design gallery shows the tokens

**Reason**: The Tokens, Colors, Spacing, Radius, Shadows and Motion pages replace the Design tokens case.

**Migration**: Open `/design?page=tokens`; `/design?case=tokens` opens the same page.

### Requirement: The design gallery shows every primitive state

**Reason**: Each primitive has its own library page with a tile per variant, size and state.

**Migration**: See the library requirement below.

### Requirement: The design gallery shows the layout components

**Reason**: The layout components each have their own library page.

**Migration**: See the library requirement below.

### Requirement: The design gallery shows every composite state

**Reason**: Each composite has its own library page.

**Migration**: See the library requirement below.

## MODIFIED Requirements

### Requirement: Consistent header and action geometry

Headers SHALL hold no maintenance items; Design's title has no picker beside it. Hands' preset icon SHALL share the trailing edge inset used by shared header action icons. Circled check/error icons SHALL share frames, ring dimensions and stroke weights with optically balanced inner glyphs. Shared add actions SHALL use solid borders at rest and on hover or keyboard focus.

#### Scenario: Shared header icons and maintenance
- **WHEN** Design or Hands headers are displayed
- **THEN** maintenance stays in the status bar, not the header, and the preset icon's trailing inset matches standard header actions

#### Scenario: Solid add actions
- **WHEN** a New project add action is idle, hovered or keyboard-focused
- **THEN** its border remains solid and its hover uses the same surface, neutral border and foreground as ordinary sidebar items, without changing dimensions, keyboard focus or disabled semantics

### Requirement: Sidebar list section headings start at the cards' edge

In the Apps, Plugins and Settings left-side lists, each section heading's text SHALL start at the left edge of its section's cards, as the Hands sidebar's layer group headings do. The cards' inner spacing and the gaps between headings and cards SHALL stay unchanged. Renaming an Apps section SHALL keep the name's text where the heading drew it.

#### Scenario: Grouped list headings
- **WHEN** Apps, Plugins or Settings shows a section heading above its cards
- **THEN** the heading's text starts at the left edge of the first card below it

#### Scenario: Renaming an Apps section
- **WHEN** the user double-clicks an Apps section heading to rename it
- **THEN** the name's text in the field starts where the heading's text was, and the field is not cut off by the list

## ADDED Requirements

### Requirement: Design is a component library

`/design` SHALL be one component library: one sidebar of 72 pages in nine groups, in the order Foundations, Actions, Forms, Navigation, Overlays, Feedback, Layout, Data and Blocks. Each page SHALL be named in one or two words, and no file, label or heading of the library SHALL contain the word "React". Sidebar rows SHALL be compact rows that show the name only, with no status or plan tag. Every page SHALL be one file registered in one list that the sidebar and the tests read.

#### Scenario: Names only
- **WHEN** the sidebar is displayed
- **THEN** its nine group headings and 72 rows show names of one or two words, with no tag

### Requirement: A library page shows one component and is addressed by its id

Each library page SHALL show its group, its name, a one-line description, where it is used, one tile with a short label for each variant, and a Usage block with the component's import drawn by the component itself. A page SHALL be addressed as `/design?page=<id>`, and an old `/design?case=<case>` link SHALL open the nearest page.

#### Scenario: Open a page
- **WHEN** the person opens `/design?page=tabs`
- **THEN** the Tabs page is shown, selected in the sidebar, with a tile for each tab variant and its Usage block

#### Scenario: Old case link
- **WHEN** the person opens `/design?case=dialogs&state=progress`
- **THEN** the Progress dialog page is shown

### Requirement: The library search is the Apps search bar

The library sidebar's search SHALL behave as the Apps search: a search button opens the field, the close button or Escape closes it, and Enter opens the first match and closes it. While a query is set, the sidebar SHALL list only the matching pages, and say so when none match.

#### Scenario: Search and open
- **WHEN** the person opens the search, types `slider` and presses Enter
- **THEN** the Slider page opens and the search closes

### Requirement: The library draws mocked blocks in isolated frames

A block that needs mocked requests, such as the dependency checklist, setup views and workflow card, SHALL be drawn from a fixture document under a content security policy that blocks real API requests, so no tile installs, builds or sends anything.

#### Scenario: A fixture attempts a request
- **WHEN** a fixture document tries to reach `/api/host/setup`
- **THEN** the request is blocked and the panel's server receives none
