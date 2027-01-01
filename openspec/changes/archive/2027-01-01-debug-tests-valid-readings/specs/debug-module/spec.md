## ADDED Requirements

### Requirement: A run without a valid reading reads incomplete
Debug Tests SHALL read a run done only when the readings it took are valid readings of what it tests. A check SHALL be able to end naming each reading it took that is not valid, in a few words; the run then reads incomplete with those as its reason, without duplicates, unless a broken result fails it.

#### Scenario: A check names readings that are not valid
- **WHEN** the Headset stereo photos test ends naming `Cable MR: Mono photo.` and `Cable VR (back): No box seen.`
- **THEN** the run's outcome is incomplete and its reason is `Cable MR: Mono photo. Cable VR (back): No box seen.`

#### Scenario: A broken result as well
- **WHEN** the same run also names `Cable VR (at start): One view drawn twice.` as broken
- **THEN** the run's outcome is failed and its reason is that finding alone

#### Scenario: Nothing named
- **WHEN** a check names no reading that is not valid and no broken result, and no reading is missing
- **THEN** the run reads done
