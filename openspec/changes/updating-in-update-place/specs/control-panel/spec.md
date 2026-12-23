## MODIFIED Requirements

### Requirement: The status bar's Rebuild follows finished rebuilds live

The status bar SHALL re-evaluate whether Rebuild is needed when a Rebuild, Rebuild all, app Rebuild or Update job ends,
and hide or show its Rebuild label at once, without a page reload, from a freshly read list of apps out of date. While
such a job runs, the bar SHALL show `Rebuilding...` or `Updating...` with a spinner in the item's place, as it shows
`Reloading...` for a restart, never a greyed Rebuild or an Update offered beside it.

#### Scenario: An app Rebuild clears the label

- **WHEN** Rebuild shows because an app is out of date and that app's Rebuild finishes
- **THEN** the status bar hides Rebuild without a reload

#### Scenario: Rebuild hides while a rebuild runs

- **WHEN** a Rebuild or Rebuild all is queued or running, or an app Rebuild while Rebuild is needed
- **THEN** the status bar shows `Rebuilding...` with a spinner where Rebuild was, instead of Rebuild, until it ends, and then
  Rebuild only if the fresh read still needs it, with no flash of the old state

#### Scenario: An Update shows Updating...

- **GIVEN** the status bar shows Rebuild
- **WHEN** an Update is queued or running, including the step that finishes workspace plugins after one
- **THEN** the bar shows `Updating...` with a spinner where Rebuild was, not a greyed Rebuild, and Rebuild returns when the
  Update ends if it is still needed

#### Scenario: Update gives way to Updating...

- **GIVEN** the status bar shows Update because the remote has new commits
- **WHEN** an Update is queued or running
- **THEN** the bar shows `Updating...` with a spinner where Update was, instead of Update, and Update returns when the job
  ends only if the panel's latest remote check still finds new commits
