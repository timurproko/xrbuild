# Spec delta

## MODIFIED Requirements

### Requirement: Developer view replays phrases

When the Developer view setting is on, the app SHALL offer typed input, a log, the declared controls and a replay of about 150 phrases in five languages that reports accuracy per language and command kind against 90% for English and 80% for the others.

#### Scenario: Replay
- **WHEN** the replay runs
- **THEN** a table of accuracy per language and command kind and the model time per sentence is shown

## ADDED Requirements

### Requirement: The test app is the Gift Workshop

The test app SHALL be the Gift Workshop: six steps (Gift, Customize, Card, Delivery, Review, Done) made only from UI Kit controls, each declared to Voice Assistant in five languages and usable without voice. It SHALL fit whole inside the part of the panel the window shows, at any window shape, with no two parts overlapping.

#### Scenario: A window of another shape than the display
- **WHEN** the test app runs in a window about 4:3, much wider or narrower than the display
- **THEN** every step, the order question and the completion are drawn whole and apart

#### Scenario: A field by voice
- **WHEN** a text field is focused by press or by voice
- **THEN** the voice pill says Writing in it and Done leaves it

#### Scenario: Continue without a gift
- **WHEN** Continue is pressed on the Gift step with no gift picked
- **THEN** the step stays and the hint says to choose a gift first

## REMOVED Requirements

### Requirement: The test app fits its window

**Reason**: The two-state test app is replaced by the Gift Workshop, which has its own requirement.

**Migration**: See The test app is the Gift Workshop.
