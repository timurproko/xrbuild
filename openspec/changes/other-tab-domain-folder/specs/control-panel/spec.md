## MODIFIED Requirements

### Requirement: The shared data folder is a workspace setting

The panel SHALL retain the saved shared-folder configuration for legacy readers but SHALL NOT offer it as the setting for new Windows packages. The Other tab of the Desktop Runtime block SHALL instead expose the Domain, and App General SHALL NOT.

#### Scenario: Name saved
- **WHEN** a workspace has a previously saved shared folder name and a new Windows package is built
- **THEN** the saved configuration remains unchanged and the new package uses the domain its admitted Run values give, else its app's domain assignment

### Requirement: Labeled rows share one height

A labeled field row SHALL take the same height whatever control it holds, at every display scale, including fractional scales such as 125% and 150%: segmented tabs in a labeled field SHALL be as tall as an input or dropdown. Controls beside the app card's Platform tabs, such as the package mode pill, SHALL stay centred on the tabs.

#### Scenario: Build and Publish with two rows

- **GIVEN** Build shows Platform and the package title and version, and Publish shows Publisher and App slug, then Live and Next version
- **WHEN** the person switches between Build and Publish on Desktop, Station or Headset
- **THEN** the Build and Publish buttons sit at the same place in the card
- **AND** the Embedded pill's centre lines up with the Platform tabs' centre

#### Scenario: Build and Publish at a fractional display scale

- **GIVEN** the panel shows at a display scale of 125% or 150%, and neither tab lists builds or live publications under its button
- **WHEN** the person switches between Build and Publish
- **THEN** the second row, the button and the card's bottom edge stay at the same place, within a fraction of a screen pixel
- **AND** the Embedded pill's centre still lines up with the Platform tabs' centre
