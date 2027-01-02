## ADDED Requirements

### Requirement: A download's status bar label is short

While a voice model download runs, the status bar SHALL read `Downloading` and its percent, such as `Downloading 71%`. Its tooltip and the Jobs drawer SHALL keep the job's full name.

#### Scenario: Voice models download
- **WHEN** a voice model download is at 71%
- **THEN** the status bar reads Downloading 71% and its tooltip names the voice models

### Requirement: Questions that accept terms are one sentence

A question that downloads or installs and accepts terms SHALL say what it does and which terms it accepts in one sentence with the terms linked in it, show further detail in a log block, and name its primary button for the action, such as Download or Install, beside Cancel. It SHALL accept and install nothing until that button is pressed. The Android platform-tools question SHALL keep its own wording.

#### Scenario: Package tools
- **WHEN** a Build needs the package tools and their terms
- **THEN** the question reads Install the package tools and accept their terms., with terms linked, the reason in a log block, and Install and Cancel

#### Scenario: The development runtime
- **WHEN** a headset run needs XR Build Dev on the Quest
- **THEN** the question names the runtime and its licence in one linked sentence, says in a log block that running in the headset's browser needs no install, and offers Install and Cancel
