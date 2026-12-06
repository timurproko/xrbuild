## ADDED Requirements

### Requirement: Receipts stay valid when the workspace moves

A receipt the panel writes SHALL record each path relative to a named root (core, workspace or user) and a hash of its inputs, and its state folder SHALL be named from root ids and root-relative paths. A receipt SHALL be valid when its inputs match, wherever its workspace is, and stale when any input differs. Native plugin and bundled project build receipts SHALL follow this.

#### Scenario: Copied workspace with unchanged inputs
- **WHEN** a workspace is copied to another folder and its plugin sources, plugin SDK headers, dependency pins and project inputs are unchanged
- **THEN** its native plugins and bundled project builds are ready without Rebuild and without rewriting any receipt

#### Scenario: Plugin SDK header changes
- **WHEN** a plugin SDK header changes after native plugins were built
- **THEN** every native plugin built with the earlier header needs Rebuild

#### Scenario: Workspace from before the change
- **WHEN** a workspace has native plugin or project build state only in folders named from absolute paths, with version 1 receipts
- **THEN** that state is read and judged as before, and the next Rebuild writes the new folder and format
