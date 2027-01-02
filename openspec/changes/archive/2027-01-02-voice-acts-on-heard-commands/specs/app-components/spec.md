## MODIFIED Requirements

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
- **THEN** the pill shows a green chip with what ran or "Undone: ..." for a moment, or an amber chip with why not
- **AND** the amber chip stays at least 4.5 seconds, longer for more words, up to 9 seconds

#### Scenario: Language change

- **WHEN** the spoken language changes
- **THEN** the language chip shows the full name of the language for 1.6 seconds, then its two-letter code

#### Scenario: Dictation

- **WHEN** a text field takes dictation
- **THEN** the pill reads "Writing in" the field's name and the words for Done and Next, in the language being spoken
