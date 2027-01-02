# voice-assistant Specification

## Purpose

Lets people operate an app with typed commands that are checked against the controls the app shows and then run as the same action a click performs.

## Requirements

### Requirement: Apps opt in and others load nothing

Voice Assistant SHALL be a library app that an app takes through a package dependency and a `componentLibraries` entry. An app without the entry SHALL contain no Voice Assistant code, model runtime or worker.

#### Scenario: Launcher
- **WHEN** Launcher is built for production
- **THEN** its output holds no Voice Assistant module

### Requirement: Commands are checked before they run

Each command SHALL be validated against the registered, currently visible and enabled controls and their ranges. A command that fails validation SHALL NOT run and SHALL say why: a value out of range names the limit, and a turned-off control says why it is off. A number control named without a number SHALL ask for one, and a choice named without an option SHALL ask which. An unsure result SHALL follow the app's When unsure setting.

#### Scenario: Unknown or out-of-range command
- **WHEN** the model names a control that is not shown, or a value outside its range
- **THEN** nothing changes and the person is told why

#### Scenario: A number beyond the limit
- **WHEN** "Quantity 100" is said and Quantity goes up to 99
- **THEN** Quantity does not change and the person is told "Quantity goes up to 99"

### Requirement: Actions follow the click path and can be undone

A validated command SHALL run through the handler a click would call. One sentence SHALL be one undo step, and a button press SHALL be reported as not undoable.

#### Scenario: Undo
- **WHEN** a sentence changed two controls and the person says undo
- **THEN** both return to their earlier values

### Requirement: Common commands are understood by rules before the model

Voice Assistant SHALL read common commands in English, Russian, Ukrainian, Polish and German by rules before it asks the commands model, using the names the app declared. A sentence the rules do not fully understand SHALL go to the model, and a rule SHALL NOT pick between controls that fit equally.

#### Scenario: A common command
- **WHEN** a sentence such as "Make it blue" is typed on a screen with a Color choice
- **THEN** the choice changes without the model being asked

#### Scenario: A command the rules do not know
- **WHEN** a sentence names something the rules do not understand
- **THEN** the model is asked and nothing changes before it answers

### Requirement: The model runtime is checked before it runs

The model runtime SHALL be loaded only when its files match the SHA-256 digests of the release the app was tested with.

#### Scenario: A changed runtime file
- **WHEN** a runtime file's bytes differ from the pinned digest
- **THEN** the model does not load and the person is told the file is not the tested release

### Requirement: Developer view replays phrases

When the Developer view setting is on, the app SHALL offer typed input, a log, the declared controls and a replay of about 150 phrases in five languages that reports accuracy per language and command kind against 90% for English and 80% for the others.

#### Scenario: Replay
- **WHEN** the replay runs
- **THEN** a table of accuracy per language and command kind and the model time per sentence is shown

### Requirement: Its settings tab reads Voice

Voice Assistant SHALL name its library settings Voice Assistant in a consuming app's App card, while the app's own card titles them App. It SHALL group its settings into the small tabs General, Audio, Performance and Debug, end Performance with the Models row, and have no Voice switch: voice is always on. A saved Voice value SHALL be ignored, not refused.

#### Scenario: App card
- **WHEN** Voice Assistant is selected in the panel
- **THEN** its settings tab reads App and shows the small tabs General, Audio, Performance and Debug

#### Scenario: Another app uses it
- **WHEN** an app that uses Voice Assistant is selected
- **THEN** its library tab reads Voice Assistant with the same four small tabs

#### Scenario: Models need attention
- **WHEN** voice models are missing or downloading
- **THEN** the Performance small tab and the tab holding it show a warning dot

#### Scenario: An older app.json
- **WHEN** an app.json saves a Voice value for the library
- **THEN** it opens without an error and the value has no effect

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

With Spoken language on automatic, Voice Assistant SHALL recognise each sentence in the likeliest chosen language and keep the earlier sentences' language unless the whole sentence is clearly another; a short sentence SHALL need more to move, a move to Ukrainian more again, and Russian only a lead over Ukrainian. A fixed Spoken language SHALL recognise every sentence in it. Only speech clearly in no chosen language SHALL be refused, answered "not understood" in the person's language.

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

### Requirement: Listening modes

Continuous SHALL listen from the start of the app while Voice is on. Push to talk SHALL listen only while the microphone button, the V key or the `push-to-talk` controller action is held. Voice off SHALL open no microphone.

#### Scenario: Push to talk
- **WHEN** speech is heard without the button held
- **THEN** it is ignored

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

### Requirement: A voice app may ask for the microphone on Browser

A Browser run of an app whose `componentLibraries` declares `bundled:voice-assistant` SHALL let the app's own origin ask for the microphone from the page that frames it, and the browser SHALL still ask the person. A Browser run of any other app SHALL NOT let it ask. Desktop and Browser SHALL decide this from the same declaration.

#### Scenario: A voice app asks
- **GIVEN** an app declaring Voice Assistant runs on Browser from its dev server
- **WHEN** it asks for the microphone
- **THEN** the browser asks the person, and once allowed the app hears the microphone

#### Scenario: Another app asks
- **GIVEN** an app without the declaration runs on Browser from its dev server
- **WHEN** it asks for the microphone
- **THEN** the browser refuses it without asking, even after the person allowed a voice app

### Requirement: Developer view shows the commands model as it changes

The developer view SHALL show the commands model's status at each change: loading with its percentage when known, ready with its device and load time, and failed with its reason.

#### Scenario: The model fails to load
- **GIVEN** the developer view shows the commands model loading
- **WHEN** the load fails
- **THEN** the view shows failed and why without anything else being done

### Requirement: Voice files are shared and verified

XR Build SHALL keep the pinned commands model, selected speech packs and their runtimes in a shared workspace store. The App card SHALL show their status and offer a download after acceptance of the Gemma Terms of Use. Other settings SHALL remain usable while the download runs.

#### Scenario: A file is missing or damaged
- **WHEN** a needed voice file is absent or does not match its pinned size and SHA-256
- **THEN** Run and Build refuse and point to the Models row, naming files for a partial or damaged store
- **AND** when every needed file is absent they show the first-download message without the file list

#### Scenario: Gemma Terms have already been accepted
- **WHEN** a person has accepted the current Gemma Terms on this computer
- **THEN** later downloads from any app or workspace start without asking again
- **AND** the Models row keeps a link to the terms where it offers Download
- **AND** a different user or a new terms version requires acceptance

#### Scenario: A download is active
- **WHEN** a person downloads the files
- **THEN** the Models row and status bar show progress, cancellation is available and the other settings remain drawn and usable
- **AND** Runs and browser previews for other apps can start while the download continues

### Requirement: Managed runs and offline packages use selected files

Managed runs SHALL read verified voice files from the workspace. Embedded packages SHALL carry the selected files and their licences and notices; apps that do not use Voice Assistant SHALL carry none. Published pages SHALL fetch from the public hosts.

#### Scenario: Languages are selected
- **WHEN** an app selects languages in more than one speech pack
- **THEN** its package carries each needed pack once and does not carry unselected packs

#### Scenario: An app runs offline
- **WHEN** an embedded voice app starts with the network blocked
- **THEN** it loads its packaged model and runtime files without a public-host request

### Requirement: Interrupted voice downloads continue

A voice model download that loses its connection SHALL retry a bounded number of times by itself, each retry continuing from the bytes already received when the host answers the asked range exactly. Every completed file SHALL still match its pinned size and SHA-256 before use. When the retries end, the Models row SHALL keep one short reason beside Download until the next press.

#### Scenario: The connection drops during a download
- **WHEN** the connection resets before or during a file's transfer
- **THEN** the download retries without a new press and continues from the bytes already received
- **AND** the Gemma Terms are not asked again

#### Scenario: The host answers the wrong range
- **WHEN** a retry's answer does not cover exactly the rest of the file
- **THEN** its bytes are not added to the partial file and the file starts again

#### Scenario: The retries end
- **WHEN** the last retry of a file fails
- **THEN** the Models row shows one short reason beside Download, also after a page reload, until the next press
- **AND** the next Download continues from the bytes kept

#### Scenario: A kept partial file is damaged or outdated
- **WHEN** a kept partial file no longer matches its record or the record names another pinned file
- **THEN** that file starts again from the beginning

#### Scenario: A download is cancelled
- **WHEN** a person presses Cancel, also while a retry waits
- **THEN** the download stops at once and keeps no partial file

### Requirement: Text fields are opened, emptied and replaced by fixed phrases

The text kind SHALL accept open (focus) and close (leave) as well as fill. In English, Russian, Ukrainian, Polish and German, saying a field's name, or "open the X field", SHALL open it; "done" SHALL leave it; "next" SHALL leave it and open the following field, or press the step's submit button in the last one; "back" SHALL open the previous field; "clear the X field" SHALL empty it and "replace it with ..." SHALL set its text.

#### Scenario: Opening and leaving
- **WHEN** "open the city field" and then "done" are said
- **THEN** the City field takes focus, then gives the voice back to commands

#### Scenario: Next in the last field
- **WHEN** the last field of a step has focus and "Дальше" is said
- **THEN** the field is left and the step's Continue is pressed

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

### Requirement: Voice marks a set control with a ring

When Action feedback is on, a control set by voice SHALL show a ring around its body for 1.5 seconds. With Action feedback off, no ring SHALL show. Voice SHALL NOT write "Set by voice" in a control's status line.

#### Scenario: The ring shows and goes
- **WHEN** a control is set by voice with Action feedback on
- **THEN** the ring shows for 1.5 seconds and then goes

#### Scenario: Feedback off
- **WHEN** a control is set by voice with Action feedback off
- **THEN** no ring shows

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

### Requirement: Spoken language offers the chosen languages

Spoken language SHALL offer Detect automatically and only the languages chosen under Languages, following a Languages change at once. A saved Spoken language that is not chosen SHALL read as Detect automatically.

#### Scenario: Two languages chosen
- **WHEN** English and Russian are chosen under Languages
- **THEN** Spoken language offers Detect automatically, English and Russian

#### Scenario: An older saved value
- **WHEN** an app.json saves Ukrainian as Spoken language while Languages holds English and Russian
- **THEN** it opens without an error and Voice Assistant listens with Detect automatically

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
