## Context

The pc-checks engine runs inside the panel for Debug Tests. After Play, its steps read the host builds (GET /api/host), the hand tracker's `input-tracker-bench.exe`, what `pnpm bench:hands` prints, Ascendis's `dist` and the skeleton layers, and stop with "press Rebuild" or "use Update". The panel menu's Rebuild and Update run from `rebuildHostInPlace` and `updateInPlace` in `rebuild-dialog.ts`, which the header and the Apps page already call.

## Decisions

- `prerequisitesFor` returns build groups (`host`, `hand-tracker`, `camera-recorder`, `bench-hands`, `ascendis`, `smoothing`) beside the install groups, from `buildNeedsFor` in `tools/pc-checks/build-needs.mjs`. The readers the engine used move to that file, so the page and the engine read each build the same way.
- The panel's `BuildNeeds` (`debug-test-builds.ts`) turns the groups into rows with a `fix` of `rebuild` or `update`. It reads the host builds as GET /api/host does, runs `pnpm bench:hands` once a minute at most while `package.json` is unchanged, and reads again at the start, after a row's Rebuild or Update, and when a run checks why it failed.
- A missing camera recorder beside a stale tracker is fixed by Rebuild, which puts it there; beside a current tracker it needs Update's source. Ascendis is built by Rebuild's app step; a workspace without it reads Not in this workspace. Tune's All steps needs every command it compares, since the page cannot know which the person wants to skip.
- The engine keeps its own checks and messages after Play: the console and the command line run without the page, and they remain the last guard.
- Row buttons use the design system's `Button` with the `ds-setup-install` class, as the Hands layer Install and the Build tab's Headset setup rows do, with no size of their own.
- A cancelled job's title is one shared `CANCELLED` (`cancelled.ts`), read through `cancelledJob` by the Rebuild and Update window and its pop-up, the build, export, publish and install windows, with a line per kind on how to start again.
- Install window titles come from one shared table, and the step counter uses the same `setProgressTitle` and `Step X of Y: name` lines the Updating and hand mesh windows use.
- The folded summary comes from `prerequisiteSummary` (`prerequisite-summary.ts`), from the same rows, installing item and Quest state that hold Play, so the heading never reads blocked while Play is allowed. The Quest's state is read through the Apps page's `useQuest` and `headsetBlocker`, only for tests that need a Quest. The fold is stored as `debug.tests.prerequisitesCollapsed` through `useStoredFlag`, as the Builds card's is.
- Notices about the app render in the Run card below the control that chooses the app; the rows that only restated a correct app choice are gone, since the notice's absence says it.

## Risks

- `pnpm bench:hands` takes seconds; its answer is kept for a minute, so a changed workspace may show for up to a minute until a row's Update, a focus or the start reads it again.
- Play now waits for a Quest on a test that needs one, which Debug Tests did not before; Apps has held Play this way, and the Quest row says why.
- Smoothing is built into the core, so in practice its row reads Ready; it is listed so a later plugin-provided Smoothing has a row.
