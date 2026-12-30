## Context

Headset tests already run a disposable Dev server copy over the cable, mark its page with `app-input-diagnostics` and read the page's input counts and controller diagnostic. A run already takes temporary headset choices through `PUT /api/projects/<id>/runtime-settings` with `{ run, headset }`, and the page polls them about once a second.

## Decisions

- One test, three independent steps. Each step launches its own copy run with known starting values, so any step can run first.
- Changes go through the existing live route with the run's start time. The engine never writes saved settings while the app runs; after Stop it compares the saved Input, Controller models, Hand ray and Pointer values with those it launched with and checks that the run's temporary layer is gone.
- After each answer the engine takes one reading: hands and controllers counts, the page's own Controller models, model load state, dot hit and dot-to-aim. The page reports nothing about colours or dot style, so those rest on the wearer's answer.
- The new logic lives in its own `live.mjs`, which shares the after-answer reading with the inputs test in `observations.mjs`. `engine.mjs` only registers the check, which keeps it under its size ceiling, and a separate module keeps the test clear of other work in `observations.mjs`.
- Live Input starts with Hand ray off, as it is by default, so a finger touch is the only way the added hands reach the panel.
- The shareable report keeps the requested change, the saved-value readback and the readings in a fixed vocabulary; free text stays local as for every test.

## Risks

Whether a change shows within about a second, and whether the dot is round and on top, can only be seen by the wearer on a real Quest. A browser or unit exercise proves the sequence and the report, not what the headset draws.
