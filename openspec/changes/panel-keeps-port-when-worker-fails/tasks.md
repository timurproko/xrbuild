## 1. The front keeps its port when a worker fails

- [x] 1.1 Start a fresh worker on the same port, holding requests, when the active worker exits or a restart fails after the handover.
- [x] 1.2 Start it only after every earlier worker has exited, and close the panel when a recovered worker fails again within a minute.
- [x] 1.3 Log why the old worker did not release its services and when a fresh worker takes over.
- [x] 1.4 Cover a worker exit during a build and a service that fails to close at restart in supervisor-level tests.

## 2. Quit ends the panel when a service fails to close

- [x] 2.1 Exit the worker with its failure when its stop fails, instead of leaving it stopping.
- [x] 2.2 Cover Quit with a service that fails to close, and update the Session closed notes in `docs/development.md`.
