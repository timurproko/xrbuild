## ADDED Requirements

### Requirement: Content under the drawer keeps its closed look

While the drawer is open, the main scrollbar SHALL keep the gaps below the header and above its bottom edge that it has with the drawer closed, at every drawer height and while the drawer is dragged. While the Apps list has no scrolling of its own, its section headings SHALL scroll with their cards; while it is pinned and scrolls, they SHALL stick at its top.

#### Scenario: Main scrollbar with the drawer open
- **WHEN** Jobs, Logs or Recordings is open at any height on a page whose workspace scrolls
- **THEN** the main scrollbar starts as far below the header, and ends as far above the drawer, as it starts below the header and ends above the status bar with the drawer closed, at both ends of the scroll

#### Scenario: Apps list under a tall drawer
- **WHEN** the drawer is tall enough that the Apps list is no longer pinned, and the workspace scrolls
- **THEN** each section heading stays at the top of its section and never covers a card

#### Scenario: Pinned Apps list
- **WHEN** the Apps list is pinned and scrolls
- **THEN** its section headings stick at its top as before

### Requirement: The render rate is named Rendering

The header's render-rate widget on Apps and Hands SHALL have the tooltip Rendering. On Hands a second line SHALL keep giving the frame time, or No frames yet. The widget's own text SHALL keep its value and fps, and the hand-tracking widget's tooltip SHALL stay as it is.

#### Scenario: Apps render rate
- **WHEN** the person points at the render rate in the Apps header
- **THEN** its tooltip reads Rendering, and a screen reader reads its value and fps with Rendering as its description

#### Scenario: Hands render rate
- **WHEN** the person points at the render rate in the Hands header
- **THEN** its tooltip's first line reads Rendering and its second line the frame time or No frames yet

### Requirement: The capture menu shows each kind's icon

The run bar's capture menu SHALL start each kind's row with the icon the capture button shows for that kind, a camera for Photo and a hand for Hands, in the row's own colour. The chosen row SHALL keep its check at the right. The icons SHALL leave the menu as wide as it was, with no name cut.

#### Scenario: Opening the capture menu
- **WHEN** a person opens the capture button's menu with Photo chosen and Hands unavailable
- **THEN** Photo shows the camera and Hands the hand at the start of the row, Photo in the accent colour with its check at the right and Hands dimmed with its icon

#### Scenario: The menu's width
- **WHEN** the capture menu opens
- **THEN** it is as wide as before the icons, and every name shows whole

### Requirement: An archived project is marked in grey

An archived project SHALL be marked with a grey label, the neutral badge's grey text on a pill that shows against the surface under it: its Archived badge on the Apps list's row and the archived tag on its card. Amber SHALL stay for states that need attention, such as an icon changed since the last package.

#### Scenario: Searching the Apps list
- **WHEN** a person searches the Apps list and an archived project matches
- **THEN** its row shows Archived as a grey label, not amber, whose pill shows on the row whether or not it is selected

#### Scenario: An archived project's card
- **WHEN** a person opens an archived project
- **THEN** its card's archived tag is the same grey label, its pill showing on the card
