## ADDED Requirements

### Requirement: The next binding menu survives the first Custom save

If saving the app's Custom schema choice redraws Application > Controllers while a binding menu is open, the panel SHALL keep the menu open and usable on the same input in the same app's settings while that input remains editable.

#### Scenario: Make a second binding during the Custom selection save
- **WHEN** a person edits a preset binding and opens the menu for another input before the new Custom schema choice finishes saving
- **THEN** the menu remains open on that input through the redraw and accepts a choice without being reopened
- **AND** a reload shows both binding edits on the app's Custom schema
