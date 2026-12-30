## ADDED Requirements

### Requirement: The headset Render check changes Anti-aliasing and Render scale while one copy runs

Check 14, `render`, SHALL end with a part that starts one copy at the default Render values and, while it runs, changes Anti-aliasing to Off, Render scale to 150%, Anti-aliasing to On and Render scale to 100% for that run only. After each change it SHALL log the layer the page reports for it, with its size, scale and multisampling, and SHALL close the log with how many changes gave the session a new layer and whether Foveation stayed.

#### Scenario: The page still reports the old layer
- **WHEN** the first report after a change still names the earlier values
- **THEN** the check keeps reading until a report names the change and its layer's scale, for at most 10 seconds

#### Scenario: Every change reaches the layer
- **WHEN** each Render scale change gives a layer of a new size and each Anti-aliasing change gives a layer with the picked multisampling
- **THEN** the closing line says 2 of 2 for each and that Foveation stayed at its startup value

#### Scenario: A change does not reach the layer
- **WHEN** a change keeps the earlier layer size or multisampling, or Foveation changes
- **THEN** the closing line counts only the changes that reached the layer, and says Foveation did not stay when it changed
