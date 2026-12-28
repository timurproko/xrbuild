## Decisions

- The look is one value, `headset.pointer`, validated by the panel and resolved field by field by the runtime, so a bad field falls back alone. Controller models and Hand ray stay declared Run fields placed in the Pointer tab.
- The runtime draws the dot as flat geometry turned toward the eye, so Dot, Ring and Ring with dot stay round and need no canvas.
- A live change is a temporary value of the run: the page sets it through the run-settings request, and the running page reads it from a scoped read about once a second, as it does for its cursor. Stop discards it.
- The preview is a small three.js view of the runtime's `ControllerRays` and `ControllerModels`, with the models served from a panel-owned staged copy. One preview survives the settings card's redraws.
- Controller models are created whenever Controllers is on and load their files on first use of Realistic, so switching to Realistic at runtime works.
