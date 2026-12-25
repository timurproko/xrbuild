## MODIFIED Requirements

### Requirement: Design is a component library

`/design` SHALL be one component library: one sidebar of 73 pages in nine groups, in the order Foundations, Actions, Forms, Navigation, Overlays, Feedback, Layout, Data and Blocks. Each page SHALL be named in one or two words, and no file, label or heading of the library SHALL contain the word "React". Sidebar rows SHALL be compact rows that show the name only, with no status or plan tag. Every page SHALL be one file registered in one list that the sidebar and the tests read.

#### Scenario: Names only
- **WHEN** the sidebar is displayed
- **THEN** its nine group headings and 73 rows show names of one or two words, with no tag

## ADDED Requirements

### Requirement: Library block pages draw the app's own views

A Blocks page that stands for a view of the app SHALL draw it with the call the app makes and sample data, never a copy of its markup. A browser test SHALL compare each such page with the app view it stands for, by the element kinds each draws and the styles that decide their look, and SHALL fail with the kinds only one side draws.

#### Scenario: Controller map follows the Controllers tab
- **WHEN** the person opens the Controller map page
- **THEN** it shows a headset app's Display card Controllers section with Left and Right tabs and one controller at a time, as Apps does, with no controller header band

#### Scenario: A page drifts from the app
- **WHEN** a library block page draws an element kind or look the app view does not, or misses one it draws
- **THEN** the parity test fails and names each differing kind

### Requirement: Library frames keep browser storage to themselves

A library fixture document SHALL keep browser storage in that document, starting empty, so a frame neither reads nor changes the tabs, folds and orders the person saved in the panel. Frames SHALL still show the panel's theme.

#### Scenario: A tile picks a tab
- **WHEN** the Controller map page's Right tile selects its Right tab
- **THEN** the panel's saved Controllers hand is unchanged, and the Left tile still shows Left
