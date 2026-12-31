## Why

A Headset app's Pointer tab decides whether the controller is drawn and whether it has a ray in one Style dropdown, turns the hand ray on with a switch and the dot on with another. A person cannot draw the controller without its ray, choose which inputs point with a ray in one place, or show the dot for hands and controllers separately.

## What Changes

- Pointer opens with a Controller switch, shown while Input has Controllers: on draws the realistic controller, off draws none.
- Ray pointer has a Mode multi-select of Hands and Controllers, each offered only while Input has it, followed by its colour circle; None draws no ray and disables the colour.
- Dot has its own Mode of Hands and Controllers in place of its switch, then its colour circle, then a round style item that shows the dot's style and opens a menu of styles, then Scale. A hand's dot shows with or without its ray, like a controller's.
- The colour circles and the style item have no labels. Ray pointer's Mode and Dot's Mode fill their rows and end at one edge, so the two colour circles sit in one column; Ray pointer leaves the style item's place empty.
- The preview follows every choice, drawing the hand smaller.
- Saved apps and presets keep how they look: `headset.controllerModels`, `headset.handRay` and `headset.pointer.rayDot` stay the stored keys. Two new values are stored only for new combinations: `headset.controllerRay: false` for a controller drawn without its ray, and `headset.pointer.handDot` and `controllerDot` for a dot on one input only.
- The Runtime card's Controllers section, its heading and tab, reads Controller.
- Debug Tests Live Pointer and Input checks the Controller switch, both Modes and the dot per input.

## Capabilities

### Modified Capabilities
- `headset-pointer`: The Pointer tab's Controller switch, Ray pointer Mode, Dot Mode and round style item, their stored values and preview.
- `controller-models`: The controller drawn without its ray, and Controller models chosen through the Controller switch and Ray pointer Mode.
- `controller-input`: The hit dot shows per input, for hands without their ray too.
- `platform-targets`: The hand ray chosen in Ray pointer's Mode.
- `controller-mappings`: The Controllers section's heading and tab read Controller.
- `pc-checks`: Live Pointer changes the Controller switch, both Modes and the dot per input.

## Impact

Headset runtime (inputs, controller and hand rays, pointer look and live poll), the Headset Run declaration, the panel's live runtime-settings route, the hand policy document stamped by Run, Build, Publish and source export, portable Run values and presets, the Pointer tab, its preview, the design system's dropdown, Debug Tests Live Pointer and Input, the README, the platform-headset README and the controller models and PC checks guides.
