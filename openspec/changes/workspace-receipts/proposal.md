## Why

Build receipts record absolute paths, and the folders that hold them are named from hashes of absolute paths. A
workspace copied to another folder (a development snapshot, a moved checkout) cannot find its own state and reports
everything as needing Rebuild, so `dev-workspace.ts` rewrites receipts kind by kind. The follow-up planned in
`workspace-preparation` (#131) makes receipts location-independent: valid when their inputs match, wherever the
workspace is.

## What Changes

- One shared receipt format: `{ version: 2, kind, owner, paths, inputs, status }`. `owner` and every recorded path
  name a root id (`core`, `workspace` or `user`) that the reader resolves; paths are root-relative; `inputs` is a
  sha256 of the kind's input set. Readers keep accepting version 1 receipts.
- Location-independent state folder keys, derived from a root id and a root-relative path. When the new-key folder
  is absent the reader falls back to the legacy absolute-path key, so existing workspaces keep working; the first
  Rebuild writes the new key and format. No re-key migration; the fallback stays until the owner drops it.
- Kinds move one at a time. This change moves native plugins, then bundled project build output. Host, services
  and embedded workspace, embedded working copies with effective output and cache maintenance, and prepared runtimes
  follow in their own changes (see design).
- Nothing changes in what any kind builds or where its output goes inside its state folder.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: receipts of native plugins and bundled project builds stay valid when the workspace moves.

## Impact

- `packages/control-panel/src`: a new shared receipt module (`receipts.ts`); `plugin-artifacts.ts` and
  `host-build.ts` (native plugin key, receipt and freshness); `project-build.ts`, `project-run-settings.ts` and
  `cache-maintenance.ts` (bundled build cache key and receipt).
- On-disk state: new `build/native/` and `build/projects/` folders appear on the first Rebuild; legacy folders stay
  on disk, still read while the new one is absent.
- Out of scope, owned by `workspace-snapshot`: what the development snapshot copies, `node_modules`, deleting the
  `dev-workspace.ts` rewrites, and settings files (`config/projects/<key>/run.json`) storing relative paths.
