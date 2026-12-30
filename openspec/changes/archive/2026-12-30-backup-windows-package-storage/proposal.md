## Why

A Windows package can select a folder that already contains files from an earlier build. Reusing the folder in
place mixes old data with new data, while refusing an unmarked folder prevents the package from starting.

## What Changes

- On first start in a safe, nonempty package folder without a complete matching owner marker, move the existing
  entries into a dated backup folder inside that same folder. Start with fresh data without copying or deleting old files.
- Record and flush the move plan before moving entries. Resume an interrupted move on the next launch, or restore
  moved entries if a move fails and stop with the existing App storage error.
- Refuse reparse points, foreign ownership and unsafe recovery state. Leave complete matching folders, other roots,
  legacy `dataFolder` contracts, the standalone Host and panel overrides unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `windows-package-storage`: Defines the dated backup, recovery and refusal behavior for a selected package folder.

## Impact

Windows Desktop and station packages with the frozen `packageStorage` contract; the native host startup and storage
checks; the real built-package fixture and package storage documentation. No panel or packaging configuration changes.
