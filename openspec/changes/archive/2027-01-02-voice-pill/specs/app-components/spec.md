## ADDED Requirements

### Requirement: Voice Assistant offers a voice pill

The Voice Assistant library SHALL export a voice pill that an app places under its panel. It SHALL show the microphone with
its state, a waveform of the live input level, one caption line, the result of the last command, the language heard and,
while models load, a loading bar with a percentage.

#### Scenario: States of the microphone

- **WHEN** voice is listening, paused, waiting for push to talk, hearing, working or blocked
- **THEN** the pill shows that state on the microphone ring, and waiting for push to talk reads "Hold the mic or V to talk"
- **AND** a blocked microphone reads "Microphone blocked · choose one in App > Audio"

#### Scenario: Captions

- **WHEN** words are heard and Captions is Live, Final or Off
- **THEN** the caption shows the words as heard, a mark until the sentence is finished, or nothing

#### Scenario: Results

- **WHEN** a command runs, is not understood or is undone and Action feedback is on
- **THEN** the pill shows a green chip with what ran, an amber chip with why not, or "Undone: ..." for a moment

#### Scenario: Language change

- **WHEN** the spoken language changes
- **THEN** the language chip shows the full name of the language for 1.6 seconds, then its two-letter code

#### Scenario: Dictation

- **WHEN** a text field takes dictation
- **THEN** the pill reads "Writing in" the field's name and "say "Done" to finish"

### Requirement: The voice pill asks what to do when unsure

The voice pill SHALL follow When unsure.

#### Scenario: Ask

- **WHEN** When unsure is Ask and a sentence fits several controls
- **THEN** the pill grows downward with the question, what was said, a UI Kit button for each choice and Cancel
- **AND** pressing a choice runs it, and Cancel drops the question

#### Scenario: Show and Nothing

- **WHEN** When unsure is Show and the assistant guessed
- **THEN** the pill asks "Do this? ..." with Yes and No, and Yes runs it
- **AND** with Nothing the pill shows no question

### Requirement: Push to talk on the pill

In Push to talk the pill's microphone SHALL listen while it is held, as the V key does.

#### Scenario: Hold the microphone

- **WHEN** Listening is Push to talk and the microphone is pressed and released
- **THEN** the sentence said between the press and the release is the one heard
