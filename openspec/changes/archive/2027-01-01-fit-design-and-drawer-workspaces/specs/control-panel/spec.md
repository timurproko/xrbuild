## MODIFIED Requirements

### Requirement: Apps stacks in a narrow window

Apps, Debug Tests, Settings, Plugins and Design SHALL stack their sidebar above their content below 758 px instead of scrolling sideways, and use 12 px inline padding on stacked cards. The stacked sidebar SHALL end above the content whether the console drawer is open or closed. While side by side, Apps SHALL fit the displayed sidebar to the space left by the details minimum, gap and padding on load and on window resize, without changing the saved width.

#### Scenario: Desktop Render in a 390px window
- **WHEN** a person opens Desktop Render in a 390px-wide window
- **THEN** the app list sits above the app's cards, the page does not scroll sideways, and every Render dropdown, its arrow included, lies inside the window

#### Scenario: Between the narrow and the full layout
- **WHEN** the Apps window is 700px wide
- **THEN** the app list sits above the app's cards and the page does not scroll sideways, while the header keeps its run control centred

#### Scenario: Wide enough for both
- **WHEN** the Apps window is 758px wide or wider
- **THEN** the app list stays beside the app's cards

#### Scenario: Settings and Plugins below the workspace breakpoint
- **WHEN** a person opens Settings or Plugins at 757 px or narrower
- **THEN** the sidebar is above the details, both lie inside the viewport, and the page does not scroll sideways

#### Scenario: Settings and Plugins at the workspace breakpoint
- **WHEN** a person opens Settings or Plugins at 758 px
- **THEN** the sidebar and details are side by side and the page does not scroll sideways

#### Scenario: Narrow and widen after dragging the Apps sidebar
- **GIVEN** a person drags the Apps sidebar to 400 px in a window wide enough to show it
- **WHEN** the person narrows the window to 800 px without reloading
- **THEN** the sidebar gets narrower, the details stay beside it, and the page does not scroll sideways
- **AND** when the window returns to its former width the sidebar returns to 400 px without another drag

#### Scenario: Design below the workspace breakpoint
- **WHEN** a person opens the Design section in a 390 px window
- **THEN** the component list sits above the page, both lie inside the window, and the page does not scroll sideways

#### Scenario: A stacked page with the console drawer open
- **GIVEN** a window 420 px wide
- **WHEN** a person opens the console drawer on Apps with an app selected, Settings, Plugins, Debug Tests or Design
- **THEN** the sidebar ends above the content instead of covering it
