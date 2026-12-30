## Context

`headset.controllerModels` (`realistic`, `simple`, `off`) decides both whether a controller is drawn and whether it has a beam. `headset.handRay` turns the hand's beam and far pointing on. `headset.pointer.rayDot` turns every hit dot on or off, except that a controller without a beam always shows its dot. The Pointer tab draws these as Controller Style, the Ray pointer heading switch and the Dot heading switch.

## Decisions

- The stored keys stay. The Controller switch and Ray pointer's Controllers choice map onto `controllerModels`: on with a ray is `realistic`, off with a ray `simple`, off without a ray `off`. On without a ray is `realistic` with a new `headset.controllerRay: false`, written only then and elided otherwise. Hands in Ray pointer's Mode is `headset.handRay`.
- `controllerRay` is a declared Headset Run parameter like `handRay`: a switch placed in Pointer, recorded in presets, portable values and the live layer. The Pointer tab draws the three parameters as one switch and one multi-select; the declaration has no derived binding, so the tab writes the parameters itself.
- Dot per input keeps `rayDot` as the master: `rayDot: false` is no dot anywhere, as today. `headset.pointer.controllerDot` and `handDot` (booleans) narrow it. An unset `controllerDot` follows `rayDot`. An unset `handDot` follows `rayDot` and the hand ray, so a saved app keeps its hand dot exactly where it had one. A Dot Mode change writes all three.
- A hand whose dot is on points like one with its ray: the runtime aims and presses with the hand's target ray and a pinch, and draws the beam only with the hand ray. A controller dot no longer shows without a beam when the controller's dot is off.
- Each Mode offers an input only while Input has it; a hidden input keeps its stored value. None disables the dependent colour, style and Scale without hiding them.
- The round style item is the design system's dropdown with option pictures, drawn as a round item the size of a colour circle that shows only the chosen picture. It is a new `swatch` variant of `Select` with its own Design page entry, so the menu, keyboard and positioning stay the dropdown's own.
- Each Mode's row ends with a colour circle and then a style-sized place: Dot's style item, or an empty place in Ray pointer. Both Modes then end at one edge and their colour circles share a column, as asked after approval.
- The Controllers section is titled Controller, so its heading and its tab both read Controller, matching the approved page.

## Risks

- Hands pointing without a beam is new behaviour. A saved app gains it only when someone picks Hands in Dot's Mode.
- Older runtimes reading a new value see only `rayDot` and `controllerModels`: a dot on one input shows on both, and a controller without a ray shows its ray. Panel Runs and new Builds carry the new runtime, so this affects only pages built before the change.
- Whether a dot, beam or model shows within about a second on a real Quest rests on the wearer's answers in Debug Tests; unit and browser tests cover the values, the stamp and what the page decides to draw.
