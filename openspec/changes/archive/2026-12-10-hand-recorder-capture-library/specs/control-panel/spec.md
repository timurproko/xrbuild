# Spec Delta

## MODIFIED Requirements

### Requirement: One run control per header

Each page's Start/Stop SHALL share one fixed-width control, centred in the header, with its lifecycle status, so neither part moves as the state changes. The status SHALL be as wide as its longest caption, centred, coloured yellow while starting, green while running, red while stopping or failed and muted when idle. The running app's dot in the Apps list SHALL follow the same status at the same moment.

#### Scenario: Run captions
- **WHEN** the run control shows a state
- **THEN** it reads one capitalised lifecycle word (Ready before any run, Starting, Running, Paused, Stopping, Stopped, Failed, Busy or Cleanup), with an app or provider name only in the hover text

#### Scenario: Tracking detail on Hands
- **WHEN** Hands is waiting for hands, sees none, stalls or drops observations
- **THEN** the run control keeps its lifecycle word and the viewport's Display box shows Waiting, No hands, Stalled or Dropped

#### Scenario: Apps list dot
- **WHEN** an app runs
- **THEN** its list dot is steady while running and blinks only while starting or stopping

#### Scenario: Starting an app
- **WHEN** the person presses Start
- **THEN** the control's status reads starting in yellow, then running in green, without the control changing size or position, and the app's list dot follows the same colours

#### Scenario: Idle or missing caption with a contributed control
- **WHEN** a visible Apps, Hands or shared app header is idle or receives an empty caption with a Record contribution after Pause
- **THEN** Ready remains visible in its reserved slot and no button moves horizontally

#### Scenario: Longer contributed lifecycle captions
- **WHEN** the caption changes among Ready, Running, Recording, Saving, Stopped and the other standard lifecycle words
- **THEN** the same fixed status width fits those captions, Start/Pause/Record retain their positions and the whole pill remains centered

### Requirement: An open page shows that its panel stopped

When the panel stops and no restart/preparation is underway, the page SHALL show Session closed with its muted icon, only the panel origin URL as description, and no buttons/spinner. The modal SHALL use native button-less focus/Escape behavior. The status bar SHALL retain its closed-session opener but no maintenance actions. The page SHALL automatically reload when the panel answers again; extension polling SHALL pause without closed-session error toasts.

#### Scenario: Panel process ends while a page is open
- **WHEN** a page is open and its panel's server stops, and no preparation answers on that address
- **THEN** within a few seconds the dimmed page shows Session closed with only its origin URL and no buttons, and the status bar shows no Restart, Rebuild or Update

#### Scenario: Closed dialog dismissed
- **WHEN** the person dismisses the button-less Session closed dialog with native Escape
- **THEN** the page stays readable, no custom focus trap runs, and the status bar's Session closed item opens it again

#### Scenario: Panel comes back
- **WHEN** the panel answers again on the same address after Session closed was shown
- **THEN** the page reloads from it by itself without requiring a Reload button

#### Scenario: Brief interruption
- **WHEN** one status read fails but the panel answers the confirming read
- **THEN** no Session closed dialog shows

#### Scenario: Restart with no panel
- **WHEN** the person clicks Restart and neither the panel nor a preparation answers
- **THEN** the page shows Session closed instead of Restart failed with a network error

#### Scenario: Extension polling during closure
- **WHEN** a plugin request encounters a transient unavailable panel and the core marks the session closed or restarting
- **THEN** it shows no failed-fetch toast, pauses reads while closed, and resumes through existing recovery/reload without suppressing genuine plugin-operation errors
