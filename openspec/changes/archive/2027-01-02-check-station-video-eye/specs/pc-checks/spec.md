## MODIFIED Requirements

### Requirement: Recorder video comparison

Debug Tests SHALL offer a separate Recorder video test. One Play SHALL compare the offered formats in 2D and 3D, and check resize and app-end settlement. It SHALL read saved clips back and leave unobserved evidence Incomplete and observed broken output Failed.

#### Scenario: An unidentified Video Start
- **WHEN** Start does not return the clip identity
- **THEN** the check closes its own app and ends the comparison without sending a Video Stop or crediting another clip

#### Scenario: Eye identity on Station
- **WHEN** the Recorder video test compares a stereo clip from its prepared Station app copy
- **THEN** the log credits the known left-eye marker, fails a known right-eye marker, or leaves unclear or unread evidence Incomplete, independently of size, codec, cadence and seek
- **AND** ordinary runs and packages do not draw the test marker
