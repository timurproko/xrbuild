## ADDED Requirements

### Requirement: The overlay toolbar sits at the shared Bar position

The Debug page's Overlay tab SHALL offer Bar position, Top or Bottom, as one shared overlay option that every app's preset uses. The running overlay SHALL draw its toolbar 8 px inside that edge of the app's output, in 2D and in each 3D eye. Overlay options saved without Bar position SHALL read as Top, and packages SHALL keep the Bar position they were built with.

#### Scenario: Bottom for every app
- **WHEN** Bar position is set to Bottom on the Debug page and apps showing Performance, Cameras, or Cameras and Everything start
- **THEN** each app's overlay toolbar ends 8 px above the bottom edge of its output

#### Scenario: Cards and lists beside a bottom toolbar
- **WHEN** the toolbar is at the bottom and the cards are placed at the bottom
- **THEN** the cards end 16 px above the toolbar, and the toolbar's lists open upward inside the output

#### Scenario: Cards on the other edge
- **WHEN** the toolbar is at the bottom and the cards are placed at the top
- **THEN** the cards start 8 px below the top edge of the output

#### Scenario: 3D and woven displays
- **WHEN** an app with Bar position Bottom shows the overlay in 3D, with or without a mouse that spans the panel
- **THEN** both eyes show the toolbar at their bottom edge

#### Scenario: Options saved before Bar position
- **WHEN** an app uses shared overlay options saved before Bar position existed
- **THEN** the Debug page shows Top and the toolbar sits at the top edge

#### Scenario: An edge that is not Top or Bottom
- **WHEN** a preset document or a package's debug config gives the toolbar an edge other than top or bottom
- **THEN** it is refused as invalid
