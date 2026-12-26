## Context

Part 1 made the staleness check content-based. The panel already has a preparation list (workspace packages, services, native, delivery runtimes, plugin dependencies) and `rebuildStaleApps`, and runs them when a person acts.

## Decisions

- **Idle gate is strict and global.** Any running app, Debug scene or Hands session, any job a person started, a queued Update or desktop setup stops the keeper, even for pieces the running app does not use. Background builds compete for CPU with a running scene, and a strict gate protects frame pacing. The cost is that an app's own build waits until Stop even when another app runs.
- **A person's action cancels, not joins.** Joining would make the person wait for work they did not ask for. A job started by a person calls `cancelBackground()` first; the HTTP server does the same for every non-GET request except passive ones (ping, activity, rendering and AI) and Cancel on a job in Jobs, and counts such a request as not idle until it is answered. The panel re-checks idle right before admitting a job. A cancelled background job is not a failure.
- **One memo for failed and still-stale pieces.** A piece whose job failed, or finished and left it stale, is not started again until a watcher version counter of its areas changes after that job ended.
- **Cancel holds.** A background job a person cancels in Jobs marks its piece held, like a failure, until a file in its areas changes; the person's own Run, Build or Publish still prepares it.
- **A busy check looks again.** It repeats after 5 s, so work and an owed restart start without a click; a restart a job needs waits for the next idle check.
- **Restart loop guard.** After a background restart the keeper writes a marker and skips non-native pieces for two minutes.
- **Watchers do not decide.** Noise (node_modules, build output, git, editor temps, backup copies) is filtered, and the content check decides whether anything is stale.

## Risks

- A native build holding files while an app starts on Windows could collide. The keeper cancels before a person's action starts and waits for Stop; no collision was observed in stand-in tests, and a real native collision is not proven here.
