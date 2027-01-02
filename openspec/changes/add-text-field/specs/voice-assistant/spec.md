# Spec delta

## MODIFIED Requirements

### Requirement: Dictation is separate from commands

While a text control has focus, a sentence SHALL fill it, added after what it holds, and SHALL NOT be run as a command, except the fixed field phrases of the next requirement. The word "done" in any of the five languages SHALL leave the field and give the voice back to commands. While a field has focus the status line SHALL read Writing in the field's name.

#### Scenario: A command word in a field
- **WHEN** a text control has focus and "Let's continue" is said
- **THEN** the field holds the words and the app does not move on

## ADDED Requirements

### Requirement: Text fields are opened, emptied and replaced by fixed phrases

The text kind SHALL accept open (focus) and close (leave) as well as fill. In English, Russian, Ukrainian, Polish and German, saying a field's name, or "open the X field", SHALL open it; "done" SHALL leave it; "next field" SHALL leave it and open the following one; "clear the X field" SHALL empty it and "replace it with ..." SHALL set its text.

#### Scenario: Opening and leaving
- **WHEN** "open the city field" and then "done" are said
- **THEN** the City field takes focus, then gives the voice back to commands

### Requirement: Text fields keep their words and their required state

A sentence that only starts with a field phrase and says more SHALL stay text while a field is focused. Undo SHALL restore the text the last fill replaced. A button declared as submit SHALL be refused while a required text control is empty, SHALL say which are missing (for example "City is needed") and SHALL mark each of them.

#### Scenario: A sentence that starts like a phrase
- **WHEN** a field is focused and "Clear skies over the city" is said
- **THEN** the field appends it as text

#### Scenario: Clear and replace
- **WHEN** the City field is open and "clear the city field", then "replace it with Paris" are said
- **THEN** the field is empty, then holds Paris

#### Scenario: Continue with a required field empty
- **WHEN** Continue is said while the required City field is empty
- **THEN** the app does not move on and says City is needed
