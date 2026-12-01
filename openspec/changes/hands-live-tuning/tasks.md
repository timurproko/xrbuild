## 1. Run-scoped editor

- [x] 1.1 Add volatile launch-snapshot state, revision validation, run fencing and a non-persistent writer.
- [x] 1.2 Route profile and generic mesh changes to the owning run and reject stale/idle writes during a run.

## 2. Live Hands controls

- [x] 2.1 Bind existing adjustment/mesh controls to the run independently of editor preset selection; preserve idle behavior and preview.
- [x] 2.2 Keep the locked preset control icon-only with an accessible launch-preset name and short generic tooltip, omit the extra header indicator, and retire runtime drafts/preferences at run boundaries.

## 3. Independent runtime drawing

- [x] 3.1 Carry run-only visibility and mesh style through acknowledged envelopes to shared runtime drawing.
- [x] 3.2 Wire DISPLAY and mesh color/brightness without changing saved profiles or browser preferences during a run.

## 4. Regression contract and documentation

- [x] 4.1 Cover the named mesh acceptance case, independent visibility, live settings, non-persistence and stop/relaunch fencing with focused tests.
- [x] 4.2 Document runtime tuning and explicitly identify hardware acceptance still required.

## 5. App preset consistency follow-up

- [x] 5.1 Match app preset choices to the Hands menu's names/order without a separate Default entry; resolve legacy/unset references without rewriting saved settings.
- [x] 5.2 Cover empty, legacy, missing and explicit choices for workspace/embedded apps, retaining launch-preset live lock/name behavior.

## 6. Mesh footer follow-up

- [x] 6.1 Remove the static supported-context description element without an empty layout slot and cover its absence in the browser regression.

## 7. Icon-only locked control follow-up

- [x] 7.1 Remove runtime-only preset text and width overrides while preserving disabled state, generic tooltip and accessible preset identity; cover identical icon markup and tab geometry across both run transitions.
