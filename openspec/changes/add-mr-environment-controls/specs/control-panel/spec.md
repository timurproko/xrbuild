## MODIFIED Requirements

### Requirement: Headset VR Environment control

With Output VR, Build Display SHALL show Environment directly under Output with a Color swatch and no View type select. With Output MR it SHALL show Brightness (0–100 %, default 100 %) and Tint (a Strength slider 0–100 %, default 0 %, with a colour swatch after it), each with a help line, and keep the saved Color. An app saved with an HDR choice by a test build SHALL open as Color.

#### Scenario: Choose a color

- **WHEN** the person picks a color
- **THEN** it is saved with the app's Headset choices and applies to Run, Build and Publish

#### Scenario: Output MR

- **WHEN** Output is MR
- **THEN** Environment shows Brightness and Tint at their saved values, and the saved color is kept

#### Scenario: Tint picked at no strength

- **WHEN** the person picks a Tint colour while Strength is 0 %
- **THEN** Strength becomes 25 % in the same edit and the Strength field shows it

### Requirement: Live Environment during a Headset Run

During an eligible Headset Run the panel SHALL apply a Color change (VR) or a Brightness, Tint or Strength change (MR) from Display without restarting the session, keep the last confirmed values visible, and disable only the control whose value waits, with "Refreshing", until a drawn frame confirms it or a concise warning says it could not be confirmed. Build's copy SHALL stay locked while the app runs.

#### Scenario: Stop

- **WHEN** the Run stops
- **THEN** the saved values apply again

#### Scenario: Page reload

- **WHEN** the headset page reloads within one Run
- **THEN** a value confirmed on the earlier page is not carried into the new page's receipt
