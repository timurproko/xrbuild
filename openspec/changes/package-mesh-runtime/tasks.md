# Tasks

## 1. Package gate admits verified mesh runtime files

- [ ] 1.1 Let payload entries from a verified mesh runtime skip only the name-pattern checks in `portableFile`, keeping containment, reserved names, credential names, uniqueness and the content leak gate; unit tests for admitted headers and tests folders and still-refused secrets and author paths.
- [ ] 1.2 Measure the content leak gate over the SOMA CPU runtime, record the findings, and scope any reviewed exception to verified mesh runtime files only; test that the exception does not apply to plugin or app files.

## 2. Mesh preset packages carry the CPU runtime and report it

- [ ] 2.1 Resolve a packaged mesh from the CPU runtime generation even when a GPU overlay is installed; test.
- [ ] 2.2 Report the mesh runtime and its size in the package build output; test the line.

## 3. SOMA and MANO plugins declare their package files and a package boot

- [ ] 3.1 SOMA: add `xrb-mesh-payload.json` (runtime `python`, `site-packages` and `assets`; service code; notices) and a package boot that runs the service next to it (private workspace pull request).
- [ ] 3.2 MANO: the same for its runtime layout (private workspace pull request).

## 4. Hand post-processing specs agree that mesh presets package their runtime

- [ ] 4.1 Modify "Mesh selection per hand preset" so Desktop and Station packages include the preset's mesh runtime, keeping browser previews and published web builds skeleton-only, with its scenarios kept.
