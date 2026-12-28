## MODIFIED Requirements

### Requirement: Shared toasts

Panel pages, core and plugins SHALL show short notices as bottom-right toasts with a tone, a title, optional detail, at most one primary action and a dismiss control. Server-side toasts SHALL reach open pages and only offer panel links as actions. Recoverable Hands errors SHALL use a toast instead of an inline message.

#### Scenario: Saving a layer fails
- **WHEN** saving a post-processing layer fails
- **THEN** a toast names the layer and the problem and offers Retry, and no inline error block appears

### Requirement: Maintenance status bar

The only inline maintenance action SHALL be Update, offered when no progress label owns the slot. Restart and Rebuild belong in More; Restart stays visible and has a reason when blocked. Pending unswapped browser assets count as Restart needed. A panel restart uses Restarting; a plain document reload uses Reloading.

#### Scenario: Nothing needed
- **WHEN** no restart, rebuild or update is needed
- **THEN** the inline area offers no maintenance action and keeps its height and console items

#### Scenario: Update available
- **WHEN** new commits are available and no active progress label owns the slot
- **THEN** Update can appear even if Restart is available in More

#### Scenario: Update failed
- **WHEN** the latest Update failed and other work is available
- **THEN** the bar still offers at most the Update action, with Restart and Rebuild remaining in More

#### Scenario: Rebuild needed
- **WHEN** host sources changed
- **THEN** there is no inline Rebuild chip and manual Rebuild remains in More

#### Scenario: A failed Rebuild can be recovered by Update
- **WHEN** the latest Rebuild failed and Update can run
- **THEN** Update can pull a fix without an extra recovery chip

#### Scenario: Jobs history is cleared during recovery
- **WHEN** the person clears finished Jobs after a failed Rebuild and Update is still available
- **THEN** the finished jobs disappear without affecting the available Update, and an older jobs snapshot cannot restore a cleared job

#### Scenario: Rebuild finishes
- **WHEN** Rebuild succeeds and its result or the panel's changed code needs a restart
- **THEN** the existing restart rules apply and the status bar has no Rebuild action after the work

#### Scenario: Restart alone
- **WHEN** the panel code changed and neither an update nor a rebuild is needed
- **THEN** More offers Restart without an inline badge, and choosing it restarts the panel

#### Scenario: Browser assets pending
- **WHEN** a development browser-asset change cannot be loaded by a stylesheet swap
- **THEN** More indicates that panel files changed until a fresh document loads

#### Scenario: Rebuild and browser assets both pending
- **WHEN** components need a rebuild and a browser-asset change needs a restart
- **THEN** the menu exposes the actions with their current availability and neither becomes an inline action

#### Scenario: Blocked by other work
- **WHEN** desktop setup blocks Restart or Update is active while Restart or Rebuild is requested
- **THEN** the blocked menu action is disabled with its reason

#### Scenario: Hovering a needed item
- **WHEN** the pointer or keyboard focus rests on the available Update chip
- **THEN** it uses the standard status bar interaction styling without introducing another maintenance action

### Requirement: The AI tab stays drawn while it reads

An app's AI tab SHALL reuse known provider offers and settings across redraws. A temporary service reload SHALL NOT make a known route appear unconfigured. An older response SHALL NOT overwrite a newer accepted setting, selection or draft.

#### Scenario: Apps page redraws
- **WHEN** the Apps page redraws while AI is shown and the settings and provider offers are unchanged
- **THEN** the same known values stay visible without an empty loading replacement

#### Scenario: A provider stops being ready
- **WHEN** fresh state confirms there are no usable provider offers
- **THEN** the tab can show Configure without changing the app's saved route

#### Scenario: Plugin services are away
- **WHEN** the panel temporarily reloads plugin services
- **THEN** known settings and offers are kept without marking the app unconfigured; if restart is required the tab offers recovery

#### Scenario: First read
- **WHEN** an app's AI tab opens before its first confirmed read and no usable provider is known
- **THEN** it does not guess settings, show a stale Configure link or write a route

### Requirement: AI tab layout and note

Tokens per call and Calls per minute SHALL share one column when applicable. When no provider can be used, the tab can offer Configure instead of the full form. The Configure link and the settings gear SHALL reuse one same-origin tab, focus the AI plugin and select the app's key storage. Configured AI that is local-only for Build or Publish SHALL show a warning dot and a Local only badge with an explanation.

#### Scenario: A provider is ready
- **WHEN** AI is on and the app has a usable provider key
- **THEN** the compact limit fields sit together, and no packaging warning appears unless Build or Publish lacks an eligible relay route

#### Scenario: No provider is ready
- **WHEN** the app has no usable provider and its offers have settled
- **THEN** Configure replaces the duplicate gear without filling in a different saved provider or key

#### Scenario: Configure
- **WHEN** the person opens Configure or the AI gear
- **THEN** the AI plugin opens in the same reusable settings tab without navigating away from Apps or saving a setting

#### Scenario: A read is refused
- **WHEN** the panel refuses to read an app's AI settings
- **THEN** the tab shows the available reason and does not commit edits based on the refused read

### Requirement: AI settings sit in the Application card

The Application card SHALL hold the app's AI tab independently of platform and without waiting for the plugin list. Run presets SHALL neither keep nor apply AI settings.

#### Scenario: AI tab in the Application card
- **WHEN** an app's Application card shows AI and the app is enabled with a usable offer
- **THEN** its controls show key storage, provider, key, model and limits as applicable, and saves affect the app's later calls

#### Scenario: Headset app before the plugin list answers
- **WHEN** a Headset app's settings cards are shown before the plugin list has answered, and AI is the saved Application tab
- **THEN** the Application card already has its AI tab and keeps it selected
- **AND** the Runtime card has no AI tab

#### Scenario: Run presets leave AI settings alone
- **WHEN** a Run preset is saved, the app's AI settings change, and the preset is applied or the Run values are reset
- **THEN** the preset holds only Run values and the AI settings stay as changed

### Requirement: A failed background build shows one toast and one status bar item

A real background build failure SHALL remain in Jobs and show one dismissible toast with Open logs per distinct diagnostic until repaired. It SHALL NOT create a status bar item. A background job whose inputs change during preparation SHALL be treated as superseded and retried after changes settle, not shown as a build failure.

#### Scenario: Background build fails
- **WHEN** a background build reports a real failure
- **THEN** a toast gives the short diagnostic and Open logs, and the status bar has no Build failed action

#### Scenario: Retry
- **WHEN** watched inputs change after a failure or a background preparation is superseded by newer inputs
- **THEN** the background keeper checks again after the quiet period, and a repeated identical failure is not announced again until repaired

## ADDED Requirements

### Requirement: Run platform settings use admitted revisions

The panel SHALL be able to paint a previously read settings block while switching platforms, but only the active platform's admitted current settings may start a Run, Build or Publish. Stale platform responses SHALL NOT reapply an earlier selection or write its settings into the newly selected platform.

#### Scenario: Change platforms during a read
- **WHEN** the person switches platforms while a settings response is pending
- **THEN** the new platform keeps its own values and starts only with its current admitted revision
