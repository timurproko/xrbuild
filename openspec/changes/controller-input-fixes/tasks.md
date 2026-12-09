## 1. Thumbstick auto-repeat fires at most one step per frame

- [x] 1.1 Change `buttonRepeat` in `packages/runtime/src/controller-actions.ts` to step at most once per frame and never carry more than one interval of debt.
- [x] 1.2 Regression test: a held `thumbstick-up` over a step target with one 5 s frame steps once.

## 2. A diagonal thumbstick presses only its dominant direction

- [x] 2.1 Change `buttonsDown` to press thumbstick directions from the dominant axis only, keeping hysteresis.
- [x] 2.2 Regression tests with the default mapping: (0.7, 0.7) steps once per tick, and up-left does not cancel to zero steps.

## 3. A fast double press between two reads gives two clicks

- [x] 3.1 Change `XrControllers.onEvent` and `read` in `packages/runtime/src/webxr.ts` so an end followed by a start between two reads yields a release edge and a new press, for trigger and squeeze.
- [x] 3.2 Regression test with the fake XR session: `selectstart`, frame, `selectend` + `selectstart`, frame, `selectend`, frame gives two presses and two releases on a Button, for trigger and squeeze.

## 4. The controller-input spec states repeat, diagonal, double-press and no-controllers rules

- [ ] 4.1 Delta spec for `controller-input` with the four scenarios; pinned strict validation passes.
