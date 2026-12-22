## ADDED Requirements

### Requirement: Apps choose how wide each eye is drawn

The runtime SHALL expose Eye width (Full or Panel, default Full) as `runtime.rendering.eyeWidth`, resolved like the other rendering fields from `app-eye-width`, the baked page settings and `RuntimeOptions.rendering`. Where the host says the window shows each eye narrower than its page width, Panel SHALL draw each eye at that shown width.

#### Scenario: Panel draws the shown width on a squeezing display

- **GIVEN** a host whose page eye is 320 pixels wide and whose window shows 160 pixels of it
- **WHEN** the app's Eye width is Panel
- **THEN** the canvas buffer is two eyes of 160 pixels, and the canvas keeps its CSS box of two 320-pixel eyes with nearest sampling
- **AND** `viewSize()` still returns 320 pixels

#### Scenario: Panel matches what the host's squeeze would have kept

- **GIVEN** the same scene drawn at Full and at Panel without anti-aliasing
- **WHEN** the Full draw is averaged two pixels to one along each row
- **THEN** every flat area matches the Panel draw exactly, and edge pixels differ only by their coverage
- **AND** the page as the browser shows it, averaged the same way, equals the Panel buffer

#### Scenario: Pointer mapping keeps CSS sizes

- **WHEN** a mouse button is pressed over a plate at Panel
- **THEN** the reported u and v are fractions of the unchanged canvas box, and the ray hits that plate as it does at Full

#### Scenario: Nothing to narrow

- **GIVEN** Panel on a browser, on a host that does not say the shown width or on a display that shows each eye at the page's width
- **WHEN** the runtime draws
- **THEN** it draws each eye at the whole page width

#### Scenario: Passes and reports follow the drawing size

- **GIVEN** Panel at Render scale 125% on a 3840-pixel eye shown at 1920
- **WHEN** the runtime reports the scene size and the Debug renderer topic
- **THEN** the drawn eye is 2400 pixels wide, the eye passes and Upscale work from it, and one console line names the drawn size when Panel starts or stops

#### Scenario: The run reports the shown width

- **GIVEN** a run under a managed panel
- **WHEN** the host says one eye is 3840 pixels wide and shown at 1920
- **THEN** its rendering report carries `eyeWidth` with page 3840 and shown 1920, and a later view message updates it

### Requirement: The host reports the shown eye width

The native host SHALL report one eye's width as the window shows it, in page pixels and never above the page's eye width, as `eye.shownWidth` in the host info and as a fourth 16-bit value in every view message.

#### Scenario: A 3D window narrower than the page

- **GIVEN** a 3D view with 3840-pixel eyes in a 3840-pixel window
- **WHEN** the host starts or switches the view
- **THEN** it reports 1920 as the shown width

#### Scenario: A window as wide as an eye

- **GIVEN** a 2D view in a window as wide as the page's eye
- **WHEN** the host reports its view
- **THEN** the shown width equals the page's eye width
