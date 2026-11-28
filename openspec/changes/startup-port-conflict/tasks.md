# Tasks

## 1. Startup recognises who holds the port

- [ ] 1.1 The probe tells a matching panel, another XR Build panel (core, workspace, projects), another program (name and process id) and a free port apart.
- [ ] 1.2 The panel's single-instance check compares the core too, so a mismatch never exits as "already running".
- [ ] 1.3 Tests in `tools/panel-bootstrap/test/runtime.test.mjs` and `packages/control-panel/test/server.test.ts`.

## 2. Startup frees the port and asks only when something would stop

- [ ] 2.1 An idle XR Build closes through its clean quit with "Closing the other XR Build", then this panel starts.
- [ ] 2.2 A busy panel or another program shows Keep it running and Stop and switch; a panel still holding the port after 30 s is closed.
- [ ] 2.3 Tests in `tools/panel-bootstrap/test/coordinator.test.mjs` and `tools/panel-bootstrap/test/browser.test.mjs`.
