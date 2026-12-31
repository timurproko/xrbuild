## MODIFIED Requirements

### Requirement: Libraries declare exposed parameters without starting applications

A component-library app SHALL be able to declare typed, serializable parameter metadata, defaults and supported values. Consumers SHALL explicitly declare which libraries they use. Discovery SHALL resolve those declarations without mounting apps, executing their run entries or requesting devices. The supported parameter kinds SHALL be a choice, a `#rrggbb` colour, a toggle (`on` or `off`), several-of (option values joined by `|`) and a heading that has a label and no value. A parameter MAY be shown only while named sibling parameters have given values, and MAY declare `lock: 'next-start'`.

#### Scenario: Launcher consumes UI Kit
- **WHEN** the panel discovers Launcher and its UI Kit library reference
- **THEN** it discovers a Theme choice containing UI Kit's registered themes without starting either app

#### Scenario: Additional library or choice parameter
- **WHEN** another library or another choice parameter is declared and consumed
- **THEN** discovery and settings presentation work from those declarations without library-specific panel branches

#### Scenario: Colour parameter
- **WHEN** a library declares a colour parameter and a consumer maps it to a scene prop
- **THEN** Settings edits it with the shared colour picker, saves a lowercase `#rrggbb` value, applies it live during a run, and falls back to the declared default for an invalid saved value

#### Scenario: Conditional parameter
- **WHEN** a parameter declares that it applies only while a sibling parameter has a given value
- **THEN** Settings shows it only while that sibling has that value, and a declaration naming an unknown sibling or an invalid sibling value is invalid

#### Scenario: Invalid declaration or reference
- **WHEN** a declaration is malformed or references an unavailable library
- **THEN** discovery does not execute application code or silently resolve an unrelated library, and existing unrelated project settings remain intact

#### Scenario: Toggle and several-of parameters
- **WHEN** a library declares a toggle and a several-of parameter
- **THEN** Settings shows them, saves their values as strings, and falls back to the declared default for an invalid saved value

#### Scenario: Heading groups parameters
- **WHEN** a library declares headings among its parameters
- **THEN** Settings shows each heading in declaration order above the parameters that follow it, and no value is saved for it

#### Scenario: Next-start lock
- **WHEN** a parameter declares `lock: 'next-start'` and its app is running
- **THEN** Settings shows it disabled, and a save that changes its value is refused until the app is stopped
