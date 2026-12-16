# UI Kit themes delta

## ADDED Requirements

### Requirement: Button cap glyphs support pressed ink

A UI Kit theme SHALL optionally specify `onCapPressed` for Button cap labels and icons. Ink SHALL blend with the visible held and return travel and settle back to normal after release, cancellation or disable, subject to the existing disabled fade. Omitting the token SHALL preserve the existing ink. This styling SHALL NOT change Button input or travel.

#### Scenario: Light Glass cap held down
- **WHEN** a pill Button with a label or a round Button with an icon is fully held in the stock Glass showcase
- **THEN** its cap glyph uses dark grey pressed ink with at least 4.5:1 contrast for the label and 3:1 for the icon against the rendered light cap in the showcase

#### Scenario: Press ends without lingering ink
- **WHEN** a Button is released or cancelled, or disabled while held
- **THEN** the cap glyph returns to unpressed ink as the cap returns, with the usual disabled fade when applicable and no stuck pressed tint after re-enable

#### Scenario: Custom and legacy ink
- **WHEN** a Button is held with a custom theme that supplies `onCapPressed`, including a theme applied mid-press
- **THEN** the cap glyph uses the supplied pressed ink at full travel without changing capture or tinting the title or status

#### Scenario: Theme without pressed ink
- **WHEN** the current theme omits `onCapPressed`
- **THEN** its cap glyph keeps the pre-existing ink throughout the press, including themes with non-white accents
