## MODIFIED Requirements

### Requirement: Immersive panel cropping retains the panel interior

An immersive run using panel cropping SHALL retain geometry inside the finite panel window and clip geometry outside its edges. The crop SHALL follow the panel's position and orientation. The crop SHALL apply to the app's content only: the runtime's hands, hand mesh, rays, pointer dot, controller models and scene cursor SHALL be drawn whole past the panel's edges, in the same pass and order, in the headset and in its eye photo.

#### Scenario: A scene crosses the panel edge
- **WHEN** a drawing crosses a moved or rotated panel edge with cropping enabled
- **THEN** pixels inside the panel remain visible and exterior pixels are discarded

#### Scenario: A hand and its ray cross the panel edge
- **WHEN** a tracked hand and its ray reach past any edge of the panel in VR or MR, with or without controllers shown and whether hands draw over the scene or not
- **THEN** both eyes and the eye photo show the whole hand and ray, while the app's content past that edge stays cropped
