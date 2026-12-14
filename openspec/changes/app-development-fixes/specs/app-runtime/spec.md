## ADDED Requirements

### Requirement: Mouse buttons are app input

The runtime SHALL keep the browser context menu off the app page in every run, press and release interaction targets
with the left mouse button only, and report each mouse button press and release over the app to listeners by button
name, including buttons pressed or released while another is held.

#### Scenario: A right click reaches the app without a context menu

- **WHEN** the user right-clicks over a running app
- **THEN** no context menu opens and `onMouseButton` listeners hear a right `down` and then a right `up`

#### Scenario: Right and middle buttons do not press UI

- **WHEN** the user presses the right or middle button over an interaction target
- **THEN** the target is neither pressed nor released

#### Scenario: A button released off the app is reported

- **GIVEN** the user pressed the right button over the app
- **WHEN** the user releases it outside the app surface
- **THEN** listeners hear a right `up` and no button stays held

#### Scenario: Only a real mouse reports buttons

- **WHEN** a touch or pen pointer presses and releases over the app
- **THEN** no mouse button events are reported

#### Scenario: Chorded buttons are reported

- **GIVEN** the left button is held
- **WHEN** the user presses and releases the right button
- **THEN** listeners hear right `down` and `up` with left still listed as held

#### Scenario: A chorded left press presses UI

- **GIVEN** the right button is held over an interaction target
- **WHEN** the user presses and releases the left button
- **THEN** the target is pressed and then released

### Requirement: Apps render with their chosen quality

The runtime SHALL apply an app's rendering settings (anti-aliasing and render scale) to browser, desktop and 3D display
runs, to each eye, and report them through `runtime.rendering`. Unset settings SHALL keep the previous rendering.

#### Scenario: MSAA is applied per eye

- **GIVEN** an app whose Anti-aliasing is MSAA 4x
- **WHEN** it runs side by side on a 3D display
- **THEN** each eye is drawn through a four-sample render target into its own half of the canvas

#### Scenario: An app without settings renders as before

- **WHEN** an app with no rendering settings runs
- **THEN** the renderer uses the browser's multisampling in 2D, none side by side, at render scale 1

#### Scenario: Apps read the settings

- **WHEN** an app reads `runtime.rendering`
- **THEN** it gets the anti-aliasing mode, its samples and filter, and the render scale of this run

### Requirement: Hands are drawn over the scene

The runtime SHALL draw tracked hands over the app's scene in every eye and render pass, so no app geometry cuts them,
unless the app opts into scene occlusion.

#### Scenario: A transparent app object drawn last

- **GIVEN** an app whose last drawn object is transparent with depth writes off
- **WHEN** a hand moves behind app geometry
- **THEN** the whole hand is drawn over that geometry

#### Scenario: Tracked hands cross an overlay

- **WHEN** a tracked hand crosses an app or runtime overlay in stereo
- **THEN** each eye finishes its scene and overlays before the hand's depth clear, mesh, joints, bones and indicators, preserving the hand's appearance without baking it into the glass

#### Scenario: The app opts into occlusion

- **WHEN** the app sets `handsOverScene: false`
- **THEN** app geometry in front of a hand hides that part of it

### Requirement: The scene mouse cursor draws last

The runtime SHALL draw a visible scene mouse cursor after UI overlays and tracked hands in each eye, at the depth of the hovered surface.

#### Scenario: A raised panel overlaps a hand

- **WHEN** the mouse hovers a panel in front of the screen plane with a tracked hand crossing the pointer
- **THEN** both eyes see the whole cursor over the hand and panel with its hotspot on the panel face

#### Scenario: The pointer leaves the panel

- **WHEN** the mouse moves off the panel into empty space without holding a target
- **THEN** the cursor returns to the screen plane

### Requirement: Apps load their own files from assets/

An app SHALL keep its models, textures, HDRIs, sounds and fonts in its root `assets/` folder and load them with
`assetUrl(path)`, which resolves the same relative URL in the dev server, the browser build and the desktop and headset
packages. The runtime's Vite plugin serves the folder in development and ships it in the build.

#### Scenario: A model in dev and in a package

- **WHEN** an app loads `assetUrl('models/robot.glb')` from its dev server and later from its built package
- **THEN** both load `assets/models/robot.glb` next to the page

#### Scenario: An older Vite config

- **WHEN** an app without `appAssets()` in its Vite config is built in the panel
- **THEN** the panel copies the missing `assets/` files into the build and logs a line asking for the plugin

#### Scenario: Outside the folder

- **WHEN** an app asks for `assetUrl('../secret.txt')` or the dev server is asked for a path outside `assets/`
- **THEN** the call is refused and the server does not answer it from the folder
