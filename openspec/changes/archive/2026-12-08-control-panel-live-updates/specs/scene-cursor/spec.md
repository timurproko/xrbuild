## MODIFIED Requirements

### Requirement: Arrow scene cursor

The `arrow` style SHALL draw a procedurally generated black arrow with a white outline and a soft shadow as a scene object seen by both eyes, with its hotspot at the tip, parallel to the panel, about 12 mm tall on the panel at scale 1 and drawn on top of the scene. It SHALL ship no image file. Every scene cursor SHALL sit on the surface under it, with no bias toward the viewer.

#### Scenario: Over nothing
- **WHEN** the mouse ray hits no interactive target
- **THEN** the arrow's tip lies on the panel's glass plane under the pointer

#### Scenario: Over a target
- **WHEN** the mouse ray hits an interactive target
- **THEN** the arrow's tip sits on the target's front-most face under the pointer, or on the component mesh it hits

#### Scenario: Click and idle
- **WHEN** the mouse button is pressed, or the mouse stays still for 2 s
- **THEN** the arrow pulses from 0.8 to full size over 0.2 s, or hides until the mouse moves again

### Requirement: Cursor setting and launch parameters

The cursor SHALL be a per-app setting offering Auto, System, Ring (with a Dot switch for ring with hover dot) and Arrow, with Auto as the default, and a Scale from 1 to 5 for every scene cursor. A saved explicit choice SHALL be preserved. Launch parameters SHALL accept `auto` and `arrow`. A packaged build or export without a cursor parameter SHALL use the cursor packaged with it, else `auto`.

#### Scenario: Fresh workspace
- **WHEN** no cursor preference has been saved
- **THEN** the setting shows Auto and runs receive `auto`

#### Scenario: Packaged build
- **WHEN** a packaged app starts without a cursor launch parameter
- **THEN** the runtime uses the cursor and scale packaged with it, else `auto`

#### Scenario: Scale
- **WHEN** an app's cursor Scale is 3
- **THEN** its scene cursor is drawn three times its scale-1 size

## ADDED Requirements

### Requirement: System cursor drawn in the scene

When `system` is chosen and the view is stereo on a display whose pointer spans the panel, the runtime SHALL draw the system pointer in the scene, because the operating system's pointer is not part of the 3D picture there; elsewhere `system` SHALL stay the real pointer.

#### Scenario: System on a panel display in stereo
- **WHEN** an app with the `system` cursor runs in stereo on a display whose pointer spans the panel
- **THEN** the runtime draws the system pointer in the scene and the host hides the operating system's pointer
