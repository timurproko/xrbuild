## 1. Shared receipt format and state keys

- [ ] 1.1 Add `receipts.ts` with the version 2 format (kind, owner, per-path root ids, root-relative paths, inputs, status), root resolution for core, workspace and user, and containment checks.
- [ ] 1.2 Add location-independent state keys and the folder lookup that falls back to an existing legacy absolute-path folder, with tests.

## 2. Native plugin receipts

- [ ] 2.1 Key native plugin state folders from root id and root-relative source, reading the legacy `b-`/`w-` folder when the new one is absent.
- [ ] 2.2 Write version 2 native receipts with the plugin source and SDK compatibility inputs; keep reading version 1.
- [ ] 2.3 Decide native plugin freshness from the version 2 inputs hash, with tests for a copied workspace, a changed SDK header and a legacy folder.

## 3. Bundled project build receipts

- [ ] 3.1 Key bundled project build folders from root id, core-relative source and storage key, reading the legacy folder when the new one is absent.
- [ ] 3.2 Write version 2 `build.json` receipts and read both versions in project output and cache maintenance, with tests for a copied workspace and a legacy folder.
