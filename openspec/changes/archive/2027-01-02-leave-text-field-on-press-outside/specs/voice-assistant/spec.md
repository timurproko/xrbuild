## ADDED Requirements

### Requirement: A press outside the field being written in ends writing

While a text field takes the words, a press outside it SHALL end writing in it, so the pill goes back to listening and
the next words are commands; the written text SHALL stay. A press on the voice pill, its microphone and its answers
included, SHALL keep the field.

#### Scenario: The Card step

- **WHEN** From holds Ben and is being written in on the Gift Workshop's Card step, and the empty panel, the card preview or the space beside the panel is pressed
- **THEN** no field is focused for voice, From still holds Ben, and no field is focused again by itself

#### Scenario: The pill and another control

- **WHEN** From is being written in and the pill is pressed, then a card style is pressed, then From and To in turn
- **THEN** From keeps the focus after the pill, the card style is picked as From is left, and To takes the focus from From
