# Proposal

## Why

Every section switch is a full page load that downloaded about 180 to 200 browser files again (1.3 to 4.1 MB), because the panel sent each with `cache-control: no-store`. The wait before a section shows is mostly those requests.

## What Changes

- Serve the panel's browser files (ui folder, SDK, chart library, three.js and React vendor modules) under `/rev/<revision>/` with immutable caching. The revision is the existing `uiRevision` of the served files, so an edit, rebuild or update gives new paths and development reload still shows edits at once. No build step.
- Documents rewrite their links and import map to that path. HTML documents and `/api` routes stay `no-store`; the ordinary file paths still answer, uncached.

## Capabilities

### Modified Capabilities

- `control-panel`: Cacheable panel files by revision.

## Impact

`packages/control-panel` server routes (`http.ts`, `ui-modules.ts`, `server.ts`) and a new `ui-revision-path.ts`.
