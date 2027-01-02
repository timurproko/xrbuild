## Decision

The Apps page keeps the plugin list it last read outside a rebuild, by the same rule that tells it a list was read during one (`ui/shared/models/plugin-rebuild.ts`). While a Rebuild or Update runs, and until a list read after it is shown, the fact that decides the Hands tab (`handsRun`, whether the preset's hands run on the app's platform) comes from that settled list, so the tab neither hides nor appears.

Input still reads the current list, so a Hands that the tracker being rebuilt hides reads Refreshing, disabled, as before. `runFactsPending` now also takes the settled facts: a hidden choice is pending only when they offered it, so a Hands that did not run on the platform before the rebuild stays hidden and Input stays enabled.

The Hands tab's preset status comes from its own read of the preset (`/api/hands/postprocessing`), every two seconds, not from the plugin list. A read made while a Rebuild or Update runs is marked so; `rebuildReadiness` (`ui/shared/models/hand-preset-status.ts`) shows such a read that finds the mesh plugin missing as Refreshing, unless the status last read outside a rebuild said the same. Once the rebuild ends, a marked read is read again at once instead of waiting for its usual interval.
