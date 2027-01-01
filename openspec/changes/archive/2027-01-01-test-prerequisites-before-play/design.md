## Context

Debug Tests listed installs and builds under Prerequisites, but each check still copied the app, built and installed the
embedded package, and verified the Windows executable after Play, in its window. Prerequisites were read one after
another on each load, the folded header counted the rows read so far, and the page added note rows with no state.

## Decisions

- `preparationFor(check, platform, part)` in `tools/pc-checks/parts.mjs` declares a test's preparation rows. The work is in
  `tools/pc-checks/preparation.mjs`, run by `TestPreparation` (`debug-test-preparation.ts`) as one panel job of kind
  `test-preparation` from the row's button, which also does every missing row before it. A record in the workspace state
  keeps what was prepared and the inputs it was made from, so a ready row is reused.
- A check receives what was prepared (`prepared` in `executeCheck`) and refuses to start without it; only
  `preparation.mjs` asks the panel for a copy or a package, or runs adb install, which a test reads from the sources.
- The page's own rows (the Quest, the panel being free) come from `test-needs.ts`, which accepts no row without a state.
- The panel answers `names: true` with the rows' names and no reads, for a page that knows nothing yet. The page keeps the
  last rows and header pills per selection in local storage and shows them until the new read; the header shows a count
  only once the list and the Quest are read. The Debug page starts the last selection's read as it loads.
- Headset setup's status is kept until a file in the plugin's config folder changes or a panel job ends.
- The embedded server serves only while its browser task is open (`EmbeddedService` stops with its task), so on a miss the
  check records whether that task was still open rather than guessing a repair.

## Risks

- A remembered result can be stale; it never lets Play start, and the start reads every row again.
- A Headset setup change made outside the plugin's config folder and outside a panel job shows at the next file change.
