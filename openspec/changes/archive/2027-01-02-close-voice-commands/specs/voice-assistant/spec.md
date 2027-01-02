# Spec delta

## MODIFIED Requirements

### Requirement: Speech runs the same checked actions

Voice Assistant SHALL turn recognised speech into sentences for the same path typed commands use. Only a finished sentence SHALL reach the assistant; words still being recognised SHALL be shown and SHALL NOT run an action. Sentences said one after another SHALL each end as one sentence, in every language, and a pause inside a sentence SHALL NOT split it.

#### Scenario: One sentence, one action
- **WHEN** a sentence is said and its words change while it is heard
- **THEN** the action runs once, after the sentence ends

#### Scenario: Commands close together
- **WHEN** short commands in one of the five languages are said one after another, with 0.3 s of quiet before each and 2.2 s after it
- **THEN** each command is one sentence with its own words, none is lost and no two are joined

#### Scenario: A pause inside a sentence
- **WHEN** a speaker stops for under a second in the middle of a sentence
- **THEN** the whole sentence is one sentence

### Requirement: Language follows the speaker among the chosen languages

With Spoken language on automatic, Voice Assistant SHALL recognise each sentence in the likeliest of the chosen languages, and keep the language of the sentences before it unless the whole sentence is clearly another; a short sentence SHALL need more to move, and a move from Russian to Ukrainian more again, while Russian SHALL need only to lead Ukrainian. A fixed Spoken language SHALL recognise every sentence in it. Speech SHALL be refused only when it is clearly in none of the chosen languages, and then SHALL run nothing and be answered "not understood" in the person's language; a language that is not chosen SHALL never be shown or named.

#### Scenario: Five languages in turn
- **WHEN** a command is spoken in each of English, Russian, Ukrainian, Polish and German
- **THEN** each runs its command

#### Scenario: A short sentence that sounds like a language that is not chosen
- **WHEN** a short sentence in a chosen language sounds more like a language that is not chosen, such as Russian heard as Kyrgyz
- **THEN** it is recognised in the likeliest chosen language and is not refused

#### Scenario: A fixed Spoken language hears another chosen language
- **WHEN** Spoken language is Polish and a sentence in German is said
- **THEN** it is recognised in Polish and is not refused

#### Scenario: A language that is turned off
- **WHEN** speech clearly in a language that is off is heard
- **THEN** no action runs and the person is told "not understood" in their own language, with no language named
