## ADDED Requirements

### Requirement: Install windows read alike

Every window that installs something SHALL take its titles from one shared place: Installing while it runs, then Installed, Install failed or Cancelled; a result that asks for more, such as Restart required, SHALL keep its own title. The line below SHALL name only what is installed, while the job keeps its own name in Jobs. An install that logs counted steps SHALL show them after the title, as Updating does, with a total that stays fixed; one without steps SHALL read Installing alone.

#### Scenario: Installing the Packaging library
- **WHEN** a person installs the Packaging library from the headset checklist
- **THEN** the window reads Installing (1/3) over Packaging library (headset)…, counting its library, Gradle cache and toolchain steps, and Installed when it ends

#### Scenario: An install without steps
- **WHEN** a person installs the desktop build tools
- **THEN** the window reads Installing with no counter over Desktop build tools…, then Installed, Install failed or Restart required

#### Scenario: XR Build Dev on the Quest
- **WHEN** a person installs XR Build Dev on the selected Quest
- **THEN** the window reads Installing (1/2) while it prepares the app and Installing (2/2) while it installs it, over XR Build Dev on the selected Quest…

#### Scenario: Cancelling an install
- **WHEN** a person cancels any install
- **THEN** its window's title reads Cancelled

### Requirement: A cancelled job reads Cancelled

A job that Cancel stopped SHALL never show a success title. Rebuild, Update, Run, build, export, publish and install windows, and the pop-up a closing Rebuild or Update window leaves, SHALL read one shared Cancelled, with a line below on how to start the work again, such as Stopped. Build again when ready. A job still stopping SHALL keep its running title until its commands have stopped.

#### Scenario: Cancelling a Rebuild or an Update
- **WHEN** a person cancels a running Rebuild or Update
- **THEN** its window closes once the commands have stopped and its pop-up reads Cancelled over how to retry

#### Scenario: Cancelling a build or an export
- **WHEN** a person cancels a running package build or source export
- **THEN** its window reads Cancelled over Stopped. Build again when ready. or Stopped. Export again when ready., never Package built or Source exported
