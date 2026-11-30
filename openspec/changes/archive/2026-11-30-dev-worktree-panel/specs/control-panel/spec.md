## ADDED Requirements

### Requirement: Embedded dev runs follow core runtime edits

While an embedded app runs with its development server, the panel SHALL mirror changes to the core's runtime package (its manifest, readme and sources) into that run's working-generation runtime copy, so the development server reloads them. The mirrored copy SHALL equal the core runtime, SHALL NOT include app sources or personal edits, and SHALL NOT change a custom project's own runtime copy. Mirroring SHALL stop when the run stops.

#### Scenario: Theme edit during a dev run

- **WHEN** UI Kit runs with Dev server checked and a file in the core's runtime sources is saved
- **THEN** the running app reloads with the change without a rebuild, and the run log names the mirrored file

#### Scenario: Next run after live edits

- **WHEN** the dev run stops after mirrored edits and UI Kit is run or built again
- **THEN** the panel accepts that working generation's runtime without an integrity error

#### Scenario: Built run

- **WHEN** an embedded app runs from built output without the development server
- **THEN** no runtime file is mirrored

#### Scenario: Custom project

- **WHEN** a custom project with its own vendored runtime runs with its development server
- **THEN** its runtime copy is never written by the panel

### Requirement: Development worktrees use the main checkout's private workspace

When the repository workspace is selected as `.xrbuild` from a linked Git worktree whose own `.xrbuild` is not a private workspace, the panel and the repository command-line tools SHALL use the main checkout's `.xrbuild`, and the panel SHALL log the workspace it chose and why. An absolute workspace path, `XRB_HOME`, the main checkout and a worktree with its own private workspace SHALL keep their selection.

#### Scenario: Panel in a development worktree

- **WHEN** `pnpm panel:repo` starts in a linked worktree without its own private workspace
- **THEN** the panel opens the main checkout's private workspace and lists every private plugin

#### Scenario: Worktree with its own workspace

- **WHEN** the worktree's `.xrbuild` is itself a private workspace checkout
- **THEN** the panel uses it unchanged

#### Scenario: Explicit path

- **WHEN** the workspace is given as an absolute path
- **THEN** it is used as given
