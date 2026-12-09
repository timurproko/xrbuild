## 1. The Interactor drives any number of ray pointers

- [x] 1.1 Replace the single mouse ray state with a map of ray pointers; add `rayMove`, `rayDown` (with a target-kind filter), `rayUp`, `rayLeave`, `rayStep`, `rayPointer` and `rayPointers`, and make the mouse methods delegate with unchanged behaviour.
- [x] 1.2 Add the `controller` event source and `TargetState.rayOver`, set the event ray for every ray pointer, and end a leaving pointer's hold with reason `lost`.
- [x] 1.3 Interactor tests in `packages/sdk/test/interaction-core.test.ts`: two pointers hold two targets, exclusivity across pointers and hands, modal, removal, leave, kind filter, step, and a full mouse trace.

## 2. UI controls accept controller rays

- [x] 2.1 Treat any ray source like the mouse in Slider, Dial and Trackball, return `controller` from `sourceOf`, add `controller` to `SliderMode` and the event payload types, and read `holder >= 0` for hand holds.
- [x] 2.2 Light hover for `rayOver` as for `mouseOver` in Button, Switch, Segmented, Slider, Dial and the return control.
- [x] 2.3 Add the optional target `step` handler and set it on Slider, Dial and Segmented targets.
- [x] 2.4 Control tests in `packages/ui-kit/test/controls.test.ts`: Button click, Switch toggle, Slider drag and step, Dial step, Segmented step from a controller pointer.

## 3. A replaceable controller mapping binds inputs to core or app actions

- [x] 3.1 Add `controller-mapping.ts` with `CONTROLLER_INPUTS` (button and axis inputs), `CORE_CONTROLLER_ACTIONS` (press, grab, step-up, step-down, recenter-panel, move-panel, none), open app action ids, the `ControllerMapping` type, `DEFAULT_CONTROLLER_MAPPING` and `parseControllerMapping`, exported from `@app/runtime`.
- [x] 3.2 Add the mapping dispatcher: held actions (`press`, `grab`), edge actions (`step-up`, `step-down`, `recenter-panel`) with thumbstick thresholds and auto-repeat, the `move-panel` axis, and app action events (pressed, released, axis value); release holds whose binding disappears.
- [x] 3.3 Mapping tests: default bindings, JSON round trip, invalid input, action id or input kind refused, a replaced mapping changes what each input does, app actions delivered as button and axis events.

## 4. The runtime reads tracked controllers and drives the UI

- [x] 4.1 Type controller input sources in `webxr.ts` and add `XrControllers.read` with stable ids, panel-frame rays and grip poses, `xr-standard` inputs, and `select`/`squeeze` edges recorded between frames.
- [x] 4.2 Wire controllers into the XR frame in `index.ts` after the hands; add `runtime.controllerMapping`, `runtime.setControllerMapping` and `runtime.onControllerAction`; move and recenter the virtual panel; leave pointers of vanished or hand-replaced sources.
- [x] 4.3 Fake-session tests in `packages/runtime/test/runtime-webxr.test.ts`: Button click from a controller, Slider drag with trigger held, a hand and a controller holding different targets, a short tap between frames, hand/controller switching, a replaced mapping, an app action event.

## 5. Each tracked controller shows a ray and a hit cursor

- [x] 5.1 Draw a line and a hit disc per tracked controller in the session, ending at the hit, hidden without a pose; nothing outside a session.
- [x] 5.2 Tests: ray length follows the hit, hidden when untracked or gone.

## 6. Docs describe controller input

- [x] 6.1 Describe controller input, the inputs and actions, the default mapping and `setControllerMapping` in `packages/runtime/README.md` and the UI library guide `packages/ui-kit/README.md`.
