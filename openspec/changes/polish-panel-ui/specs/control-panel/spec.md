## MODIFIED Requirements

### Requirement: Shared toasts

Panel pages, core and plugins SHALL show short notices as toasts in the bottom-right corner with a tone, a title, an optional line and up to two actions. Server-side toasts SHALL reach every open page and only offer panel links as actions. Recoverable Hands errors SHALL appear as toasts with their Retry or Use saved actions instead of inline messages. Browser app previews SHALL present runtime status notices using the same dismissible toast component and styles rather than a full-width status bar, without changing app styling or requiring standalone runtimes to depend on panel assets.

#### Scenario: Saving a layer fails

- **WHEN** saving a post-processing layer fails
- **THEN** a toast names the layer and the problem and offers Retry, and no inline error block appears

#### Scenario: Browser preview has no WebXR hand support

- **WHEN** a Browser preview runtime reports that WebXR is unsupported
- **THEN** a bottom-right toast shows Hand unavailable, the explanatory text and a dismiss button without a full-width bar

#### Scenario: Runtime notice lifecycle

- **WHEN** a preview reports another runtime status, successfully enters XR or disposes its runtime
- **THEN** the previous notice is replaced or cleared, including while notification assets are still loading

## ADDED Requirements

### Requirement: Plugin Settings requires visible controls

Plugins SHALL omit the entire Settings section when no renderable settings exist, including when Debug's shortcut is the only configuration field. Plugins with visible runtime, panel or configuration controls SHALL retain their settings and save behavior.

#### Scenario: Debug has no visible settings

- **WHEN** the person selects Debug with only its shortcut metadata
- **THEN** neither an empty Settings card nor its heading/divider is rendered

### Requirement: Debug chart identity

Debug SHALL use the chosen Part Alternation Mark emoji (U+303D with U+FE0F emoji presentation) only in the Plugins list and plugin header, through the same glyph/font/tint rendering path as Hands at 23px and 38px respectively. It SHALL NOT substitute a custom chart SVG. The Debug navigation entry SHALL remain plain text, with no icon and aligned with the other page entries.

#### Scenario: Debug appears across panel surfaces

- **WHEN** the person views Debug in Plugins and opens navigation
- **THEN** Debug's list/header icons use the clear zigzag emoji through the shared tinted glyph classes, while its navigation entry stays aligned plain text without an icon
