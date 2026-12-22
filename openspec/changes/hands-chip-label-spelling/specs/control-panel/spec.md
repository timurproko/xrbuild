## MODIFIED Requirements

### Requirement: Settings show what a run actually uses

A plugin's runtime setting MAY declare `inUse`: a pattern for its provider's hand status text and a short label containing `{1}`. An app's Hands section SHALL show that label after the preset status as a neutral chip with `{1}` from the selected value, and as a green chip with the reported value while a run reports matching status text; Settings SHALL show the reported label after the field's control during that run. Invalid declarations SHALL be rejected.

#### Scenario: Library version in use

- **GIVEN** the tracker's library setting declares what it reports when its library loads
- **WHEN** an app runs and the tracker reports the loaded library version
- **THEN** the Hands section shows that version as a green chip after the preset status, and Settings shows it after the library dropdown

#### Scenario: No run yet

- **WHEN** no app is running
- **THEN** the Hands section shows the selected library version as a neutral chip, and Settings shows no label after the field

#### Scenario: Selected value spelled as its option

- **GIVEN** a select's option label, less a trailing note in parentheses, differs from its value only in case, such as `tensorrt` labelled "TensorRT (experimental)"
- **WHEN** no app is running and that option is selected
- **THEN** the Hands section's neutral chip shows the label's spelling, "TensorRT", and a label worded otherwise leaves the value
