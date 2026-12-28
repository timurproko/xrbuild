## MODIFIED Requirements

### Requirement: Headset has one published immersive launch policy

Headset SHALL package only the canonical published HTTPS destination through its existing browser launcher, which requests XR entry. It SHALL expose no Embedded, Framed or startup choice in UI, presets, saved output or packager input. No local WebView or bundled-content execution path SHALL remain. The source archive, signing identity and final-artifact integrity checks remain supported.

#### Scenario: Ordinary Headset package
- **WHEN** the person builds a current published app for Headset
- **THEN** the APK points its launcher at that HTTPS app with the existing XR-entry request, independently of local Headset Run
- **AND** the verified source inventory remains included, without executable built-app assets or a local-content server

#### Scenario: Legacy Embedded setting
- **WHEN** a Headset project or preset contains an old Embedded value, including an explicit enabled value or the old implicit default
- **THEN** reading it neither rewrites storage nor reports an error, and the launcher policy still targets its published page with an XR-entry request
- **AND** an explicit settings or preset save omits that obsolete Headset choice without dropping other settings, and no Embedded input reaches the Headset target

### Requirement: Headset Run starts the app on a connected Quest

With Headset selected, Run SHALL open the local app on one authorized headset over Cable or ADB over Wi-Fi, without Publish or package Build. It SHALL use app-owned reverse mappings and the admitted Run settings and bindings. The headset's browser offers manual entry; a verified development launcher attempts entry automatically and falls back to the browser. Stop SHALL revoke the run and release what it owns.

#### Scenario: Run by cable
- **WHEN** a headset is on the cable and the person presses Run with Dev server off
- **THEN** the panel uses current built output or prepares stale output, without a package build or publication, and the chosen path opens the app

#### Scenario: Run with the dev server
- **WHEN** the person presses Run with Dev server on and an authorized headset
- **THEN** the panel starts the app from source; the browser page offers Enter, or the verified launcher attempts automatic entry

#### Scenario: Android starts the activity but the app does not draw
- **WHEN** an automatic launch does not complete an admitted immersive draw within its bounded startup window
- **THEN** the panel logs the last known startup stage, retires that attempt and falls back to the browser path

#### Scenario: Browser waits for Enter
- **WHEN** the browser has loaded the current run but the person has not entered immersive mode
- **THEN** the panel can display Running for the loaded page, without treating it as proof of a draw or enabling controls that require an immersive frame

#### Scenario: Stale status report
- **WHEN** a page from a cancelled or replaced launch reports an immersive frame
- **THEN** the report cannot make the current launch ready or revive the cancelled launch

#### Scenario: Stop
- **WHEN** the person presses Stop during launch or after the page loads
- **THEN** the admitted page loses permission to enter, its session is asked to end, the panel attempts to close its owned target, and its routes and dev server are released without force-stopping the headset browser or closing unrelated app tabs

### Requirement: Headset Run offers Dev server and a connection choice

The Headset Run tab SHALL show the connection's status and let the person pick Cable or WiFi and toggle Dev server. While the selected transport is unknown the status SHALL read Refreshing; Run stays off until a usable device is confirmed. A late reply for another selection SHALL NOT activate Run or display a runtime Install offer.

#### Scenario: No Quest
- **WHEN** no authorized headset is connected over the chosen connection
- **THEN** the status reads Disconnected and Run is off with the reason in its tooltip

#### Scenario: Quest not plugged in
- **WHEN** adb is installed and no headset is plugged in
- **THEN** the Run tab shows no setup warning, only the status and Run's tooltip

#### Scenario: No adb installed
- **WHEN** Headset setup has installed no adb and its platform-tools step can install on this PC
- **THEN** the Run tab offers Install with an explanation under the Platform row and hides connection controls while the tools are missing

#### Scenario: Install adb from the Run tab
- **WHEN** the person presses Install and accepts the Android SDK licence
- **THEN** Headset setup installs platform-tools, and the panel refreshes the connection from a fresh read without a restart

#### Scenario: No adb and no installable step
- **WHEN** Headset setup has installed no adb and its platform-tools step cannot install on this PC
- **THEN** a warning under the Platform row explains the tools dependency and names where to install it

#### Scenario: USB debugging not allowed
- **WHEN** a headset on the cable lists as unauthorized
- **THEN** the warning asks to allow USB debugging in the headset, and a cable run is refused with that reason

#### Scenario: Dev server
- **WHEN** Dev server is on and the person edits the app's source
- **THEN** an in-place update reaches the existing page and a full reload requires a new entry and an admitted draw

#### Scenario: Wi-Fi
- **WHEN** the person chooses WiFi and plays with a headset available on the cable
- **THEN** the panel can enable its Wi-Fi transport and save the address for reconnecting without the cable

### Requirement: Headset Run prepares a local immersive runtime explicitly

Headset Run SHALL offer an optional development launcher install only on a usable headset where supported. Installation requires explicit acceptance of the runtime licence, the provisioned toolchain and verified pinned helper bytes. The local launcher is signed separately from app packages. Play SHALL NOT install dependencies, change browser permissions or replace a launcher belonging to another PC.

#### Scenario: Runtime missing on an authorized headset
- **WHEN** the panel can use the headset but its optional development launcher is missing
- **THEN** the connection status stays visible, Install is offered when supported, and Play can use the browser without installing it

#### Scenario: Install fails verification
- **WHEN** the provisioned helper does not match the pinned release
- **THEN** setup reports the verification failure and installs nothing on the headset

#### Scenario: Runtime ready
- **WHEN** the headset already has this PC's verified development launcher
- **THEN** Play reuses it and attempts automatic entry through the scoped local gateway, without an app package build

### Requirement: Headset Dev server reloads return to immersive rendering

A supported in-place development update SHALL leave the current immersive session running. A full reload SHALL require an admitted draw from the current page; the optional launcher attempts re-entry and the browser page offers Enter again. Pending reopen work SHALL NOT restart a stopped run.

#### Scenario: In-place update
- **WHEN** the dev server updates the app in place
- **THEN** the app displays the update in its current session without launching the runtime again

#### Scenario: Full reload
- **WHEN** a dev server change requires a full page reload
- **THEN** the updated document enters through its current launch path and the panel accepts only a fresh draw for that document

#### Scenario: Stop during reload
- **WHEN** the person presses Stop while a reload is pending
- **THEN** the pending reload cannot reopen the app and its routes are removed

## ADDED Requirements

### Requirement: Local Headset Run keeps bounded startup timings

The panel SHALL record fixed startup milestones and keep up to twenty timing summaries per panel port in local application data. The history SHALL omit app identifiers, launch URLs, device identifiers, command output and admission receipts.

#### Scenario: Startup reaches a conclusion
- **WHEN** a traced launch first draws, stops before drawing or fails
- **THEN** the newest summary records the outcome and measured stages without private launch data

### Requirement: An early confirmed launcher crash can retry once

A fresh matching browser crash before the launcher loads its document SHALL permit one retry with a new run lease while Play is still active. The panel SHALL NOT retry solely because a headset is quiet or asleep, or attempt to dismiss the system crash dialog.

#### Scenario: Second early crash
- **WHEN** the retry also encounters a confirmed startup crash
- **THEN** the panel retires the retry and tries the manual browser path, which can still be blocked by the system crash dialog
