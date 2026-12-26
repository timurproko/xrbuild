## MODIFIED Requirements

### Requirement: Curated Widgets categories

The Widgets tab SHALL place Performance first and Capture second, with Cameras and plugins explicitly declaring Capture topics under Capture and other sources afterward. Group headings SHALL use shared section-heading typography and keep the space of a left sidebar list's section headings above and below; palette grips and labels SHALL share a vertical center. Synthetic hand sample widgets SHALL be omitted without rewriting authored presets or removing unrelated source functionality.

#### Scenario: Known diagnostic groups
- **WHEN** the Library is opened
- **THEN** Performance precedes Capture, Cameras appears under Capture and Synthetic samples is not offered

#### Scenario: Space around a group heading
- **WHEN** the Widgets tab shows Capture under Performance
- **THEN** the space above and below the Capture heading equals the space above and below a section heading in the Apps sidebar
