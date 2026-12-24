## MODIFIED Requirements

### Requirement: Hands page is drawn by React components

The Hands page SHALL be one React root drawn from the design-system primitives and composites, with the DOM ids, classes and data attributes the controllers and tests read kept. Controllers SHALL publish models into the page's store and receive changes through its callbacks, and the page's React files SHALL NOT read nodes out of the document.

#### Scenario: First paint

- **WHEN** a person opens the Hands page
- **THEN** the header, the run control, the Setup form and the four tabs (Setup, Transform, Display, Layers) are on the page before the page script runs, with the same ids as before

#### Scenario: Controls stay native

- **WHEN** a controller or a test reads an adjustment number or a range
- **THEN** it finds the same native input, drawn finished by the design-system number field

#### Scenario: Dropdowns carry a value

- **WHEN** a controller or a test reads the provider, animation, view or object dropdown
- **THEN** it finds a hidden input with the dropdown's value, a `change` event when the person picks, and the choices in the owner's `data-options`

#### Scenario: The page reads no document nodes

- **WHEN** the files in `ui/react/hands/` are read
- **THEN** none calls `document.querySelector` or `document.getElementById` outside the boot file, and none draws once with `drawInto`
