## MODIFIED Requirements

### Requirement: One run control per header

Each page's Start/Stop SHALL share one fixed-width control, centred in the header (after the brand in a window 620px wide or narrower), with its lifecycle status, so neither part moves as the state changes. The status SHALL be as wide as its longest caption, centred, coloured yellow while starting, green while running, red while stopping or failed and muted when idle. The running app's dot in the Apps list SHALL follow the same status at the same moment.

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

#### Scenario: Narrow window
- **WHEN** Apps, Hands or Debug is open in a 420px-wide window and the run control shows any status, a recording's red counter included
- **THEN** the run control follows the brand instead of sitting centred, covers neither the brand nor the controls beside it, and its whole status lies inside the window
- **AND** header controls that no longer fit on the line wrap onto the next


## ADDED Requirements

### Requirement: Apps stacks in a narrow window

Apps and Debug Tests SHALL stack their list above their content wherever the window is too narrow to show both side by side, 758px under 1200px, instead of scrolling sideways. Stacked, every card SHALL use 12px inline padding, so the cards line up.

#### Scenario: Desktop Render in a 390px window
- **WHEN** a person opens Desktop Render in a 390px-wide window
- **THEN** the app list sits above the app's cards, the page does not scroll sideways, and every Render dropdown, its arrow included, lies inside the window

#### Scenario: Between the narrow and the full layout
- **WHEN** the Apps window is 700px wide
- **THEN** the app list sits above the app's cards and the page does not scroll sideways, while the header keeps its run control centred

#### Scenario: Wide enough for both
- **WHEN** the Apps window is 758px wide or wider
- **THEN** the app list stays beside the app's cards
