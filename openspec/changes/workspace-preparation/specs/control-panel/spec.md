## ADDED Requirements

### Requirement: One preparation list decides readiness

Every kind of state the panel prepares SHALL be an entry in one ordered list with a readiness check and a prepare step. The Rebuild needed notice, Rebuild, and the checks before Run and Build SHALL use only this list: Rebuild SHALL prepare every entry that is not ready, in order, and Run and Build SHALL refuse with the first entry's reason.

#### Scenario: One kind is not ready
- **WHEN** the workspace packages no longer match the lockfile and every other entry is ready
- **THEN** the panel reports Rebuild needed with that reason, and Rebuild prepares only that entry

#### Scenario: Build with an unprepared entry
- **WHEN** Build is pressed while an entry it needs is not ready
- **THEN** Build refuses before starting the package job and names the entry and how to prepare it

### Requirement: Plugin dependencies are prepared before Build

A plugin's declared dependency or package prerequisite that is missing or does not match its pins SHALL be a preparation entry. Its check SHALL run before a package job starts, and its prepare step SHALL use the plugin's declared preparation, stating the download size and source before fetching anything.

#### Scenario: Declared dependency missing
- **WHEN** an app's package needs a plugin dependency that is not present in the workspace
- **THEN** the panel reports Rebuild needed naming that dependency, before any package job starts

#### Scenario: Dependency downloads
- **WHEN** Rebuild prepares a dependency that must be downloaded
- **THEN** the panel shows its size and source and asks before downloading

### Requirement: Receipts do not depend on location

A receipt SHALL record paths relative to the root that owns them and a hash of the inputs that produced its result. A receipt SHALL be valid when its inputs match, wherever its workspace is, and stale when any input differs. Receipts written in the earlier format SHALL stay readable until replaced.

#### Scenario: Copied workspace with matching inputs
- **WHEN** a workspace is copied to another folder and its sources, SDK headers, lockfiles and toolchain are unchanged
- **THEN** its prepared results are ready in the copy without being rebuilt or rewritten

#### Scenario: Input changed
- **WHEN** the plugin SDK header of the core changes
- **THEN** every native plugin result built with the earlier header is reported as needing Rebuild

### Requirement: Development snapshots behave like a normal workspace

Preparing a development snapshot SHALL copy sources, settings and existing output only, with no step specific to any kind of prepared state. After the copy the snapshot's readiness SHALL come from the same preparation list as a normal workspace.

#### Scenario: Fresh snapshot
- **WHEN** a development snapshot is prepared from a workspace
- **THEN** it reports the same readiness as that workspace, and one Rebuild makes it ready for Run and Build
