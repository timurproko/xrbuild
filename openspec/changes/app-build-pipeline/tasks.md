# Tasks

## 1. Pipeline stages run every package build

- [ ] 1.1 Add a pipeline module with resolve, stage, verify and target stages and a neutral staged layout; move the package build onto it.
- [ ] 1.2 Cover the stage order and the staged layout with unit tests on a fixture app and plugin.

## 2. Plugins declare their runtime payload in one manifest

- [ ] 2.1 Read and validate the version 2 payload manifest, resolving plugin-relative and pinned-dependency sources without absolute paths.
- [ ] 2.2 Read version 1 runtime lists and include files as compatible inputs with a build warning.
- [ ] 2.3 Add payload manifests to the embedded plugins and document the format and the migration for workspace plugins.

## 3. Completeness and leak gates refuse unsafe output

- [ ] 3.1 Fail the build on a missing declared file or a plugin library import that resolves outside the staged tree.
- [ ] 3.2 Fail the build on an undeclared file, an absolute author path or a build-tool marker in names, text, source maps or binary strings, with the reviewed host exception list.
- [ ] 3.3 Report each finding with the staged path and the reason, and write no output.

## 4. The desktop packager runs as the first target

- [ ] 4.1 Hand the verified read-only tree to the desktop packager through the existing contract and refuse workspace reads from targets.
- [ ] 4.2 Cover a hand provider fixture whose package contains its dependency runtime, models and configuration.
