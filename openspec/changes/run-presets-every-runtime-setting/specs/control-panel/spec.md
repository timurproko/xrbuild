## ADDED Requirements

### Requirement: Run presets cover every setting of the Run settings tabs

Every control in the tabs of an app's Run settings block (Display, Render, Debug and Other; on Headset also Pointer, Hands and Controller) SHALL be saved in the current platform's Run values, so a change shows Custom, Save preset keeps it, choosing a preset applies it and Reset to defaults clears it. Dev server, the Run platform and the App card SHALL stay outside Run presets.

#### Scenario: Desktop's Debug switches follow a preset
- **GIVEN** a Desktop Run preset saved with Overlay On and Close button Off
- **WHEN** the person switches Close button On
- **THEN** the menu shows Custom, and choosing the preset again turns Close button Off with Overlay On for the next Run and Build

#### Scenario: Desktop's Output follows a preset
- **WHEN** the person chooses a Desktop Run preset saved with another Output and screen
- **THEN** Output shows that display and screen, and a screen that is not connected shows as not available and Run refuses until another is chosen
- **AND** a connected screen first chosen after the page listed the screens, on this page or another, shows by its name while the page reads the list again, never as not available

#### Scenario: A preset saved before
- **GIVEN** a Run preset saved before Overlay and Close button were Run values
- **WHEN** the person chooses it
- **THEN** the app's own Overlay and Close button apply, and the preset still matches the values it was saved from

#### Scenario: A new setting in a tab
- **WHEN** a control is added to a tab of the block without a Run value on a platform that draws it
- **THEN** the coverage test fails and names the control

## MODIFIED Requirements

### Requirement: Debug overlay app setting

On supported platforms, Debug Settings SHALL show Overlay enablement as a Desktop Run value, saved in the working copy and Run presets and outside browser preferences; without a stored value the app-local choice of earlier versions applies. Authorized edits during a run SHALL affect only that session. An empty saved layout set SHALL disable Overlay and save it Off so selecting a layout later does not turn it on. Console widgets SHALL remain independent of visibility.

#### Scenario: Overlay off
- **GIVEN** the accepted saved setting is On with a nonempty layout selection
- **WHEN** the person turns Overlay Off during an authorized active run
- **THEN** only that run's overlay turns Off, the console keeps its widgets, and the next launch uses the saved On value unless it was independently changed

#### Scenario: Where it shows
- **WHEN** Browser or Headset is the current Run platform, or Debug is unavailable
- **THEN** Settings shows no DEBUG section

#### Scenario: Empty to nonempty across reload
- **GIVEN** Overlay is saved On with one selected layout
- **WHEN** the last layout is removed from the working selection or deleted in standalone Debug, then the panel reloads and the person selects a new layout
- **THEN** the accepted enablement is Off and the next admitted operation keeps it Off until an explicit toggle On
- **AND** there is no rewrite of a previously admitted run or delivery snapshot

#### Scenario: Overlay off while idle
- **WHEN** the person explicitly saves Off while the app is idle with a nonempty layout selection
- **THEN** another client and subsequent supported Run and Build use Off without erasing the selected layouts

#### Scenario: A preset turns the overlay on without a layout
- **WHEN** the person chooses a Run preset that stores Overlay On but none of its Debug layouts exists
- **THEN** no overlay shows, and the switch reads Off and cannot be turned on until a layout is chosen

#### Scenario: An overlay switched on before it was a Run value
- **GIVEN** the overlay was switched On for the app on this computer before it was a Run value
- **WHEN** the app's values hold no Overlay
- **THEN** the overlay stays On with its layouts, and Reset to defaults returns to that choice

### Requirement: Apps can show a close X

The panel SHALL offer Debug > Close button per app as a Desktop Run value, off by default and carried by runs and packages; without a stored value the app's own choice applies. When enabled on a fullscreen native-host run, a trusted mouse SHALL reveal the top-right X; hands SHALL pass through it. The X SHALL appear at screen depth in both eyes, and its glyph, hit area and insets SHALL scale with physical output height. The launcher return control SHALL remain separate.

#### Scenario: A station build closes for the agent to restart it
- **WHEN** a fullscreen station package has Close button on and the user clicks the X with the mouse
- **THEN** the X opens confirmation; only Confirm requests host closure so the station agent can start it again

#### Scenario: Mouse activity and idle fade
- **WHEN** the trusted mouse moves, then hovers the X or becomes idle
- **THEN** the X shows in grey, brightens and enlarges the glyph alone on hover, and fades after two idle seconds outside confirmation

#### Scenario: Full HD and 4K output
- **WHEN** the fullscreen output is 1080 or 2160 device pixels tall in mono, SBS or woven stereo
- **THEN** the 24-pixel glyph, 2-pixel stroke, 48-pixel target and 20-pixel insets use their base sizes at 1080 and double at 2160, regardless of browser pixel ratio

#### Scenario: Display changes
- **WHEN** the reported viewport height or device pixel ratio changes
- **THEN** the X is resized using physical output height divided by 1080, clamped to 1×–3×, without resizing the confirmation panel

#### Scenario: Not offered where closing cannot work
- **WHEN** the app runs in a browser, a windowed desktop run, or an icon render with Close button on
- **THEN** no close X is shown

#### Scenario: Turning it off overrides the app's own default
- **GIVEN** the app's code turns the close X on
- **WHEN** the user switches Close button on and then off and runs the app fullscreen
- **THEN** no close X is shown

#### Scenario: A package that opens the published app carries the choice
- **GIVEN** a fullscreen Desktop package with Embed off, built after Close button changed since the last publication
- **WHEN** the package opens the published app
- **THEN** the close X follows the package's choice, carried in the address it opens

#### Scenario: The app's own choice without a stored value
- **GIVEN** the app's `app.json`, or a bundled app's personal choice, turns Close button on and its Desktop values hold no choice
- **WHEN** the app runs fullscreen or is packaged
- **THEN** the X is offered, and switching Close button stores the choice in the values

#### Scenario: Locked while the app runs
- **WHEN** the app runs
- **THEN** Close button cannot be changed until the app stops

### Requirement: Run preset payloads carry portable intent only

Both new stores SHALL contain only applicable General, Mouse, Pointer, Render and Domain intent, Headset controller bindings, one Hands library preset reference, a set of Debug library layout references with Desktop's Overlay and Close button choices, and portable plugin contributions subject to separate admission. Platform SHALL scope the record outside its payload. The codec SHALL preserve explicit values separately from defaults and local effective values.

#### Scenario: Store selections without copying their libraries or resolving the machine
- **WHEN** portable intent contains a display or monitor choice, a Hands preset selection or Debug layouts
- **THEN** it retains only portable selection identities, never a raw monitor index, device serial, Hands parameters, Debug layout definitions or Debug topic bindings
- **AND** checking the stored shape neither dereferences the libraries nor substitutes available hardware

#### Scenario: Round trip explicit intent
- **WHEN** the values include an explicit false, an empty input or Debug selection, an explicit Overlay or Close button Off, or an explicit Render value equal to an app default
- **THEN** those values survive the round trip, and the explicit Render value remains distinct from App default or Inherit

#### Scenario: Headset input toggles retain saved choices
- **WHEN** a Headset preset or working copy has a Hand ray or Controller models selection and Hands, Controllers or both are turned off and on again
- **THEN** the input edits succeed and neither saved preference is rejected, erased or replaced
- **AND** the preferences remain saved intent even when the corresponding control or runtime effect does not apply

#### Scenario: Headset controller bindings
- **WHEN** a Headset payload carries both hands' controller bindings in a schema's shape
- **THEN** they are stored whole, while app controller action declarations and Browser or Desktop bindings are refused

#### Scenario: Nonportable or inapplicable values
- **WHEN** a proposed payload includes platform, Dev server, App settings, UI Kit, app controller actions, controller bindings outside Headset, package identity or version, Embed, Publish settings, panel appearance, recording, calibration, machine bindings, secrets, paths or values outside the platform's portable schema
- **THEN** admission refuses the payload rather than copying or silently stripping those fields

### Requirement: Debug overlay Off precedes a new layout selection

When an edit chooses Debug layouts after none were shown, or leaves none, a stored overlay On SHALL be written Off in the same write, and the app-local overlay of earlier versions SHALL be saved Off before the selection. When an edit empties the selection, a stale local revision on that Off write SHALL be retried, so no accepted state has a reselection with the overlay On.

#### Scenario: Selection write refused after Off
- **GIVEN** the saved overlay is On with no shown layout
- **WHEN** an edit choosing a layout is refused after the overlay was saved Off
- **THEN** the overlay stays Off and the selection is unchanged

#### Scenario: Concurrent local write while emptying
- **WHEN** the last layout is removed while another write changes the app-local revision
- **THEN** the overlay is still saved Off before the edit is answered

#### Scenario: A stored overlay with a new selection
- **GIVEN** the stored overlay is On and no layout is shown
- **WHEN** an edit chooses a layout
- **THEN** the layout is stored with the overlay Off, and a refused edit changes nothing

### Requirement: Running app locks Run presets

While an app runs, its Run presets button SHALL be disabled with a reason. The post-Save Apply SHALL be skipped only when an edit of the app's values is queued.

#### Scenario: Run presets while running
- **WHEN** the selected app runs
- **THEN** its Run presets button is disabled with a tooltip asking to stop the app, and becomes enabled after Stop

#### Scenario: Hand timeline with an unavailable screen
- **WHEN** a diagnostic client tries to start a timeline capture for an app whose saved screen is unavailable
- **THEN** native Run admission refuses the request before starting capture

#### Scenario: Save preset while a non-value write is queued
- **WHEN** a person saves a preset while only a library write is queued
- **THEN** the saved preset is applied afterwards and shown as the selection

#### Scenario: Save preset while the Overlay switch is queued
- **WHEN** a person saves a preset while an Overlay switch is queued
- **THEN** the switch is saved and the Apply is skipped, like any queued edit of the values

#### Scenario: Another client edits between Save and Apply
- **WHEN** another client writes the app's values after Save landed and before its Apply
- **THEN** the Apply is refused as stale, no error is shown and the other client's values stay
