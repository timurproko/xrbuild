# Spec Delta

## MODIFIED Requirements

### Requirement: Excluded contexts remain skeleton-only
Browser previews, published web builds and unmanaged launches SHALL not use the optional mesh sidecar. Offline packages SHALL include the committed post-processing selection, its runtime and its supervisor through the build pipeline, with package-relative paths only. The global mesh selection SHALL not block excluded operations or be implicitly erased. Credentials and machine-local paths SHALL not enter portable output. Hands SHALL disclose the remaining limitation in one line.

#### Scenario: Publication with a saved mesh selection
- **WHEN** a Hand app is previewed or published as a web build with a mesh plugin selected globally
- **THEN** the existing operation proceeds without mesh processing or mesh runtime credentials

#### Scenario: Package with a saved mesh selection
- **WHEN** a Hand app is packaged with a mesh layer selected
- **THEN** the package contains the layer runtime and supervisor and runs the mesh on a machine without the author's workspace
