## ADDED Requirements

### Requirement: A window takes the voice while it is open

A control MAY be declared as part of a window, as that window's dismiss control, or as guarded. While a control of a window is shown, voice SHALL drive only that window's controls, a sentence with a no or cancel word SHALL press its dismiss control, and other commands SHALL be refused. A guarded control or action SHALL run only when its own words are said, never on a commands model guess.

#### Scenario: Cancel in a window
- **WHEN** the order window is open and "Отменить" is said
- **THEN** its Cancel is pressed, the window closes and nothing is undone

#### Scenario: A control behind the window
- **WHEN** the order window is open and a control behind it is named
- **THEN** nothing changes and the person is told to close the window first

#### Scenario: A guess at a guarded control
- **WHEN** the commands model proposes Place order for "Sure, go ahead with it"
- **THEN** the order is not placed and the person is told to say "Place order"

## MODIFIED Requirements

### Requirement: Commands are checked before they run

Each command SHALL be validated against the registered, currently visible and enabled controls and their ranges. A command that fails validation SHALL NOT run and SHALL say why: a value out of range names the limit, and a turned-off control says why it is off. A number control named without a number SHALL ask for one, and a choice named without an option SHALL ask which. An unsure result SHALL follow the app's When unsure setting.

#### Scenario: Unknown or out-of-range command
- **WHEN** the model names a control that is not shown, or a value outside its range
- **THEN** nothing changes and the person is told why

#### Scenario: A number beyond the limit
- **WHEN** "Quantity 100" is said and Quantity goes up to 99
- **THEN** Quantity does not change and the person is told "Quantity goes up to 99"

### Requirement: Dictation is separate from commands

While a text control has focus, a sentence SHALL fill it, added after what it holds, unless the whole sentence is a command: done, next, back, undo, delete the last word or sentence, clear, or another control named with its value. A sentence that only contains such words SHALL stay text, and "write" before a command SHALL write it. While a field has focus the status line SHALL read Writing in the field's name.

#### Scenario: A command word in a field
- **WHEN** a text control has focus and "Let's continue" is said
- **THEN** the field holds the words and the app does not move on

#### Scenario: Delete the last word
- **WHEN** a field holds "Santa Claus. Next year we meet" and "delete the last word" is said
- **THEN** the field holds "Santa Claus. Next year we", and undo brings the word back

#### Scenario: Another control named in a field
- **WHEN** From has focus and "Card style, festive" is said
- **THEN** From is left empty and without focus, and Card style is Festive

#### Scenario: A control named with an unclear value
- **WHEN** From has focus and Card style is named with a word that is none of its options
- **THEN** nothing is written, From is left and the person is asked which Card style

### Requirement: Text fields are opened, emptied and replaced by fixed phrases

The text kind SHALL accept open (focus) and close (leave) as well as fill. In English, Russian, Ukrainian, Polish and German, saying a field's name, or "open the X field", SHALL open it; "done" SHALL leave it; "next" SHALL leave it and open the following field, or press the step's submit button in the last one; "back" SHALL open the previous field; "clear the X field" SHALL empty it and "replace it with ..." SHALL set its text.

#### Scenario: Opening and leaving
- **WHEN** "open the city field" and then "done" are said
- **THEN** the City field takes focus, then gives the voice back to commands

#### Scenario: Next in the last field
- **WHEN** the last field of a step has focus and "Дальше" is said
- **THEN** the field is left and the step's Continue is pressed

### Requirement: Swatches, tiles, steppers and step bars can be driven by voice

VoiceSwatches and VoiceOptionTiles SHALL be choice controls whose options accept aliases. VoiceStepper SHALL be a number control: a set value, up and down, where up and down without an amount move by one. VoiceStepBar SHALL offer one go-to-step action per step, named by its name or its number, refused with the reason for steps not reached and for the current step. All SHALL work in English, Russian, Ukrainian, Polish and German.

#### Scenario: Picking a tile
- **WHEN** "teddy" is said for tiles named Gift box and Teddy bear
- **THEN** Teddy bear is picked

#### Scenario: Going to a step not reached
- **WHEN** "go to done" is said and that step is not reached
- **THEN** the step bar stays where it is and the request is declined

#### Scenario: A step by its number
- **WHEN** "Шаг номер три" is said on the Review step
- **THEN** the Card step opens
