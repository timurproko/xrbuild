## MODIFIED Requirements

### Requirement: Side panel in fullscreen

In fullscreen the Hands page SHALL show a sidebar button at the top right of the view that shows or hides the side panel. The panel SHALL be hidden on every entry to fullscreen. When shown, it SHALL float over the right edge of the view as a panel, below the top-right buttons and as tall as its content, without narrowing the view or covering the whole side, and its controls and menus SHALL work without leaving fullscreen. Outside fullscreen the button SHALL be hidden.

#### Scenario: Entering fullscreen

- **WHEN** the person enters fullscreen on the Hands page
- **THEN** the 3D view fills the screen, the side panel is hidden and the sidebar button labelled Show sidebar is at the top right

#### Scenario: Showing the side panel

- **WHEN** the person presses the sidebar button in fullscreen
- **THEN** the side panel floats over the right edge of the view, the view stays full screen, the button reads Hide sidebar, and a setting chosen in the panel applies while fullscreen stays

#### Scenario: Hiding the side panel

- **WHEN** the person presses the sidebar button again
- **THEN** the side panel hides and the view stays full screen

#### Scenario: Leaving and entering again

- **WHEN** the person leaves fullscreen with the panel open and later enters it again
- **THEN** the page shows the panel as before fullscreen with no sidebar button, and the new fullscreen starts with the panel hidden
