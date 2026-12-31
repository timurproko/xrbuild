## ADDED Requirements

### Requirement: Speech runs the same checked actions

Voice Assistant SHALL turn recognised speech into sentences for the same path typed commands use. Only a finished sentence SHALL reach the assistant; words still being recognised SHALL be shown and SHALL NOT run an action.

#### Scenario: One sentence, one action
- **WHEN** a sentence is said and its words change while it is heard
- **THEN** the action runs once, after the sentence ends

### Requirement: Language follows the speaker among the chosen languages

With Spoken language on automatic, Voice Assistant SHALL recognise each sentence in the language the speaker uses among the chosen languages, keep the last language for a phrase too short to tell, and refuse speech in a language that is off. A fixed Spoken language SHALL refuse a different language.

#### Scenario: Five languages in turn
- **WHEN** a command is spoken in each of English, Russian, Ukrainian, Polish and German
- **THEN** each runs its command

#### Scenario: A language that is turned off
- **WHEN** speech in a language that is off is heard
- **THEN** no action runs and the person is told which language was heard

### Requirement: Listening modes

Continuous SHALL listen from the start of the app while Voice is on. Push to talk SHALL listen only while the microphone button, the V key or the `push-to-talk` controller action is held. Voice off SHALL open no microphone.

#### Scenario: Push to talk
- **WHEN** speech is heard without the button held
- **THEN** it is ignored

### Requirement: Dictation is separate from commands

While a text control has focus, a sentence SHALL fill it, added after what it holds, and SHALL NOT be run as a command. The word "done" in any of the five languages SHALL give the voice back to commands.

#### Scenario: A command word in a field
- **WHEN** a text control has focus and "Let's continue" is said
- **THEN** the field holds the words and the app does not move on

### Requirement: Captions, feedback and microphone failures are shown

The test app SHALL show the listening state, the words heard (as Captions says), the language, the result of the last sentence, a mark on the control that changed (when Action feedback is on) and a button for each clarification choice. A refused, missing, busy or unsupported microphone SHALL be named in plain words and listening SHALL NOT start.

#### Scenario: Refused microphone
- **WHEN** the browser refuses the microphone
- **THEN** the app says it was refused and stays not listening

### Requirement: Debug shows the voice

The app SHALL publish the topics Voice and Voice timing through `runtime.debug`. Words heard SHALL be published only when Keep transcripts in logs is on.

#### Scenario: Words hidden
- **WHEN** Keep transcripts in logs is off
- **THEN** the Voice topic carries no words

### Requirement: The microphone is chosen in Settings

Voice Assistant SHALL declare a Microphone setting, System default unless another is chosen, and SHALL switch to a newly chosen microphone without restarting the app. A chosen microphone that is not connected SHALL make the app use the system default and say so in its status line. The microphone's name SHALL NOT appear in Debug topics, logs or the compiled app package.

#### Scenario: Another microphone is chosen while listening
- **WHEN** the Microphone setting changes during a run
- **THEN** listening continues on the new microphone

#### Scenario: The chosen microphone is missing
- **WHEN** the chosen microphone is not found when listening starts
- **THEN** the system default is used and the status line says the chosen one is not connected
