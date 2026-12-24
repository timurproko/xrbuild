## Why

During a package build the open page kept losing its session although the panel and the build kept running. A page polls panel extensions: a hand recorder reads its state every 750 ms from several places, and the extension list is read every 3 s. Each of those reads waited for any running plugin discovery check, with no time limit, and other reads gated on discovery did the same. With the event stream that made six held requests, all of the browser's connections to the panel, whenever a check ran. A slow check (a busy disk, antivirus, many plugins) then kept the page's own ping from reaching the panel, and after a failed read the page showed Session closed.

While a job runs, a discovery check cannot replace the loaded plugin services: the panel leaves that refresh until the job ends. Waiting for the check therefore changed nothing a read could show.

## What Changes

- While a job runs, a page read gated on plugin discovery answers at once from the loaded plugin services: the extension list, an extension's own reads and its browser files, managed tool pages and the gated API reads.
- Extension reads during a job also answer from the extensions already loaded, without re-reading extension declarations from disk.
- With no job running, reads wait for a running check as before. Actions that need fresh services keep their gate and deadline.
- `docs/development.md` says which reads wait for the check and when.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: page reads during a job no longer wait for plugin discovery.

## Impact

`packages/control-panel/src/panel.ts`, `server.ts` and `panel-extensions.ts`, `test/plugin-discovery-deadline.test.ts` and `docs/development.md`. A read answered during a check can show services the check then marks as changed; the panel refreshes them after the job and tells open pages, as before.
