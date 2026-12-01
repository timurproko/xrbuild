# Hand input delta

## MODIFIED Requirements

### Requirement: Consistent execution and package resolution

Managed native runs, development runs, browser previews and packages SHALL resolve logical Hand before execution or dependency staging. Only one source SHALL feed logical Hand. A native context with a source that does not support it SHALL fail explicitly; a browser context SHALL follow per-platform Hand availability. Packages SHALL freeze a portable resolved selection without requiring the author's panel or workspace at runtime.

#### Scenario: Native built and dev runs
- **WHEN** the same Hand-enabled app is launched in built and development modes
- **THEN** both receive the same selected concrete provider and effective provider settings

#### Scenario: Browser context mismatch
- **WHEN** a Hand-enabled browser preview or publication selects a native-only source
- **THEN** it runs without Hand input, logs once that the selected source does not run in the browser, and neither starts a native worker nor selects WebXR

#### Scenario: WebXR source
- **WHEN** the selected browser source is WebXR
- **THEN** hand delivery uses the existing joint adapter only in an explicitly entered supported session

#### Scenario: Offline package
- **WHEN** a native package is built and the workspace selection subsequently changes
- **THEN** the package retains its checked concrete provider/configuration snapshot and runs without reading workspace preferences

## ADDED Requirements

### Requirement: Per-platform Hand availability

Hand availability SHALL be decided per platform by one shared rule from the selected source's declared platform, and the panel, runs and packages SHALL use that same rule. A browser preview or publication whose selected source does not support the browser SHALL run without Hand input and report that once, without failing, starting a native worker or silently selecting WebXR.

#### Scenario: Shared answer for every caller
- **WHEN** the panel inventory, a run and a package ask whether Hand is available on a platform
- **THEN** they all receive the same answer, provider and reason from the shared rule

#### Scenario: Panel offers Hand per platform
- **WHEN** an app is set to a platform the selected Hand source does not support
- **THEN** the Input choice does not offer Hands for that platform and the app's saved Hand input is kept for the other platform
