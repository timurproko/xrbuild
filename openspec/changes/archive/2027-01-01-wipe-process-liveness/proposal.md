## Why

The explicit wipe behind `pnpm panel:dev:clean` treats a recorded process id that Windows refuses to open as possibly
running. A run whose process has exited, but whose handle another program still holds, is then never wiped. The
scratch sweep already checks such ids against the running processes; the wipe should do the same.

The CI hand steps of the host job and of the native lane also leave their test root unset, so their scratch goes to the
ProgramData fallback instead of the runner's temp folder like the other steps.

## What changes

- The wipe and the sweep share one liveness check: a refused id counts as running only when the running processes list it.
- A failed process listing keeps the run.
- The raw hand transport, hand provider worker and hand acquisition steps set `XRB_TEST_ROOT` under the runner temp folder.
