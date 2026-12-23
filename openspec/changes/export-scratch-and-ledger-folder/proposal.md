## Why

Export ZIP failed on a Windows PC with `.artifacts/yorvi-ch1/proof.tsx: source changed during staging`. The project tells agents to keep proof builds, captures and logs in the app's ignored `.artifacts/` folder, and source export copied that folder as app source, so an agent writing its proof while the export ran failed the export. The same run warned that staging recovery could not use the cleanup ledger, because the ledger folder could not be made private below the root of the PC's second drive.

## What Changes

- Source export leaves `.artifacts` folders out at any depth, as the embedded build inputs and the managed dev watcher already do.
- On Windows, making a new private folder (the cleanup ledger's, and the development identity store's) rewrites its owner only when the owner is not already the current user. A standard user may set the access list of a folder they created below a second drive's root, but not rewrite its owner.
- `docs/source-export.md` and `docs/development.md` describe both.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `source-export`: source payloads omit `.artifacts` scratch.
- `control-panel`: the cleanup ledger folder is created private on any local NTFS drive a standard user can write.

## Impact

`packages/control-panel/src/source-payload.ts`, `packages/control-panel/src/private-storage.ts`, their tests and the two documents. An app whose own source sits in a folder named `.artifacts` no longer exports it; an entry pointing into it fails with the package, field and target, like other excluded folders.
