# Platform targets spec delta

## ADDED Requirements

### Requirement: Headset Mode changes during an eligible local Run

A managed Headset Run that supports alpha-blend AR and allows passthrough background switching SHALL use one immersive AR session for both MR and VR appearances, including when saved Mode starts as VR. VR SHALL draw an opaque app background from its first immersive frame; MR SHALL reveal the room behind the app. A change SHALL not end the session or save the temporary appearance. Build, Publish and packaged apps SHALL retain their saved Mode behavior.

#### Scenario: Confirm a live choice
- **WHEN** a person chooses the other Mode during an eligible Run
- **THEN** only Mode is temporarily disabled, its last confirmed value remains visible with Refreshing, and the new value appears after the current headset document reports a matching drawn XR frame

#### Scenario: A request times out
- **WHEN** the current headset document does not confirm a requested Mode within the bounded wait
- **THEN** the panel retains the confirmed value, shows a warning, expires undelivered work, and reconciles the actual drawn appearance before another choice can be made

#### Scenario: A document or panel reloads
- **WHEN** the headset page or panel reloads while a Run continues
- **THEN** Mode is reconciled with the current document, stale work from an earlier document cannot be applied, and a switch already in flight in that document is observed rather than cancelled by another panel

#### Scenario: Stop
- **WHEN** the Run stops after a live choice
- **THEN** pending work is discarded and Mode returns to the saved next-Run value

#### Scenario: Passthrough is unavailable
- **WHEN** an app opts out of passthrough background switching or the browser does not support AR
- **THEN** Mode is unavailable with its reason and an unsupported AR browser keeps native VR

#### Scenario: AR entry is refused
- **WHEN** AR entry is denied or does not yield alpha blending
- **THEN** the app does not silently downgrade and offers a deliberate Enter VR action in the headset
