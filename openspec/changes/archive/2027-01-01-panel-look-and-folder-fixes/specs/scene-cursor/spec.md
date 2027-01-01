## MODIFIED Requirements

### Requirement: Cursor setting and launch parameters

The cursor SHALL be a per-app setting offering Auto, System, Ring (as Ring or Ring with dot, picked on the cursor preview, for a ring with a hover dot) and Arrow, with Auto as the default, and a Scale from 1 to 5 for every scene cursor. A saved explicit choice SHALL be preserved. Launch parameters SHALL accept `auto` and `arrow`. A packaged build or export without a cursor parameter SHALL use the cursor packaged with it, else `auto`.

#### Scenario: Fresh workspace
- **WHEN** no cursor preference has been saved
- **THEN** the setting shows Auto and runs receive `auto`

#### Scenario: Packaged build
- **WHEN** a packaged app starts without a cursor launch parameter
- **THEN** the runtime uses the cursor and scale packaged with it, else `auto`

#### Scenario: Scale
- **WHEN** an app's cursor Scale is 3
- **THEN** its scene cursor is drawn three times its scale-1 size
