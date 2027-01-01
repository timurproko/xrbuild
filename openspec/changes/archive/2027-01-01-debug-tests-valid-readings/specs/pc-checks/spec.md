## MODIFIED Requirements

### Requirement: Debug Tests fail on their own broken result
A Debug Test SHALL give the run each finding that shows its own result broken, in a few words, so the run fails: a result it made that did not open again, a stereo photo drawn wrong, a setting that did not take effect, an input read while unticked, a Live Pointer change kept after Stop or a dot off its ray's tip, a failed Wake hand-back, a benchmark comparison that stopped, or an answer of no to the test's own question.

#### Scenario: A Quest connection answer of no
- **WHEN** the Quest connection test reads Disconnected with the cable in
- **THEN** the run fails with `Stays Connected while plugged in: no.`

#### Scenario: A stray Live Pointer dot
- **WHEN** the page draws the dot 475 mm from its ray's tip
- **THEN** the run fails with `Dot 475 mm from the ray's tip.`, once however many rows read it

#### Scenario: A live change the layer did not take
- **WHEN** Render scale 150% while running gives the session's layer no new size
- **THEN** the run fails with `Anti-aliasing and Render scale while running: Render scale 150% did not reach the layer.`

#### Scenario: A comparison that stops
- **WHEN** the fresh frames comparison of a full Tracker tuning run stops
- **THEN** the other comparisons still finish and the run fails with `Fresh frames: bench:hands fresh stopped with code 1.`, as the part run alone does

#### Scenario: The app stopped drawing after the wait
- **WHEN** the wearer answers No to whether the app still draws after the Play on a sleeping headset wait
- **THEN** the run fails with `App stopped drawing after the wait.`

#### Scenario: A photo or result that is only missing
- **WHEN** a photo was not taken, a mono photo names why, or a benchmark command the workspace lacks was not compared
- **THEN** that alone does not fail the run

## ADDED Requirements

### Requirement: Debug Tests name readings that are not valid
A Debug Test SHALL give the run each reading it took that is not a valid reading of what it tests, in a few words, so the run reads incomplete: a Not tested verdict, a Sync render or camera view the host did not have as the step names, a page that did not report what the verdict needs, a stereo photo not taken, mono or without a box, a lane skipped, a TensorRT run that fell back to CUDA, unreadable status lines, or MR that fell back to VR.

#### Scenario: A Not tested verdict
- **WHEN** the host did not present at the next refresh with the option on
- **THEN** the run is incomplete with `Option on: not presented at the next refresh.`

#### Scenario: A variant without its Sync render
- **WHEN** the Sync on variant of Hand shake by speed runs with Sync render with tracking off
- **THEN** the run is incomplete with `Sync on: Sync render with tracking Off.`

#### Scenario: MR that fell back to VR
- **WHEN** Hand appearance's MR part draws in VR because the browser has no mixed reality
- **THEN** its reading is skipped, it asks no MR question, and the run is incomplete, as Headset VR and MR reads the same fallback

#### Scenario: A TensorRT run on CUDA
- **WHEN** a TensorRT replay run fell back to CUDA
- **THEN** the run is incomplete with `TensorRT fell back to CUDA.`

#### Scenario: A valid reading that does not hold
- **WHEN** tracking fps drops more than 5% with the camera view on, or the present option gains nothing
- **THEN** that reading is valid and the run reads done

#### Scenario: A hand timeline read without saving
- **WHEN** Scene detail High, Medium and Low or Camera view off and on reads a run's hand timeline
- **THEN** it reports a Hand timeline reading, as a check that saves one does
