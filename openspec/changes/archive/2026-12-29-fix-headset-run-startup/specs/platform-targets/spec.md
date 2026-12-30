## MODIFIED Requirements

### Requirement: Headset Run starts the app on a connected Quest

With Headset selected, Run SHALL open the local app on one authorized headset over Cable or ADB over Wi-Fi, without Publish or package Build. It SHALL use app-owned reverse mappings and the admitted Run settings and bindings. The browser offers manual entry; a verified development launcher attempts entry automatically and falls back to the browser. Run SHALL report and retire a browser launch that misses its startup deadline. Stop SHALL revoke the run and release what it owns.

#### Scenario: Run by cable
- **WHEN** a headset is on the cable and the person presses Run with Dev server off
- **THEN** the panel uses current built output or prepares stale output, without a package build or publication, and the chosen path opens the app

#### Scenario: Run with the dev server
- **WHEN** the person presses Run with Dev server on and an authorized headset
- **THEN** the panel starts the app from source; the browser page offers Enter, or the verified launcher attempts automatic entry

#### Scenario: Android starts the activity but the app does not draw
- **WHEN** an automatic launch does not complete an admitted immersive draw within its bounded startup window
- **THEN** the panel logs the last known startup stage, retires that attempt and falls back to the browser path

#### Scenario: Browser launch does not reach an admitted page
- **WHEN** Android accepts the browser launch, directly or after automatic fallback, but the app does not check in before the deadline
- **THEN** the panel ends the attempt, releases its routes and Dev server, and shows the last confirmed stage with Retry in the app’s Run card

#### Scenario: Retry after a failed browser launch
- **WHEN** the person selects Retry after the failure
- **THEN** the panel uses the normal Run checks and current settings to start a fresh attempt that cannot accept reports from the failed run

#### Scenario: Launch diagnostics
- **WHEN** an automatic or browser launch advances, falls back, or fails
- **THEN** the panel logs the path and observed checkpoints, including the last confirmed stage on failure, without logging private launch data

#### Scenario: Browser waits for Enter
- **WHEN** the browser has loaded the current run but the person has not entered immersive mode
- **THEN** the panel can display Running for the loaded page, without treating it as proof of a draw or enabling controls that require an immersive frame

#### Scenario: Stale status report
- **WHEN** a page from a cancelled or replaced launch reports an immersive frame
- **THEN** the report cannot make the current launch ready or revive the cancelled launch

#### Scenario: Stop
- **WHEN** the person presses Stop during launch or after the page loads
- **THEN** the admitted page loses permission to enter, its session is asked to end, the panel attempts to close its owned target, and its routes and dev server are released without force-stopping the headset browser or closing unrelated app tabs
