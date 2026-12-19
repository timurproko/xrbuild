## ADDED Requirements

### Requirement: Hands page is drawn by React components

The Hands page SHALL draw its header, run control, viewport tools, Display widget, side panel, Setup form, tab strip and the forms of its adjustment, layer, post-processing and recorder views with React components, keeping the DOM ids, classes and data attributes the controllers and tests read. The three.js hand view SHALL remain an imperative island and the live session wire SHALL be unchanged.

#### Scenario: First paint

- **WHEN** a person opens the Hands page
- **THEN** the header, the run control, the Setup form and the four tabs (Setup, Transform, Display, Layers) are on the page before the page script runs, with the same ids as before

#### Scenario: Controls stay native

- **WHEN** a controller or a test reads the provider select, an adjustment number or a range
- **THEN** it finds the same native element, enhanced by the design system as on other pages

### Requirement: Display choices follow the page's state

The Display widget over the 3D view and the Display tab's switches SHALL be drawn from one model that the page publishes, and a checkbox SHALL show a choice as on only while its layer can draw.

#### Scenario: A layer cannot draw

- **WHEN** a mesh layer's prerequisites are missing
- **THEN** its Display choice is disabled and unchecked in both places, with the hint to install them in the Layers tab

#### Scenario: A filter is on

- **WHEN** a filter layer is selected
- **THEN** the provider's skeleton is the uncorrected row and the filter adds its own row under its name

### Requirement: Tabs that do not fit move to a menu

The tab strip SHALL show the tabs that fit and list the rest in a More tabs menu that opens on its button, closes on Escape or an outside press, and moves focus with the arrow keys.

#### Scenario: A narrow side panel

- **WHEN** the side panel is too narrow for every tab
- **THEN** the tabs that do not fit appear in the More tabs menu and selecting one shows its panel
