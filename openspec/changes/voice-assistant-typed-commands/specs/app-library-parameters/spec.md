## MODIFIED Requirements

### Requirement: Libraries declare exposed parameters without starting applications

A component-library app SHALL be able to declare typed, serializable parameter metadata, defaults and supported values. Consumers SHALL explicitly declare which libraries they use. Discovery SHALL resolve those declarations without mounting apps, executing their run entries or requesting devices. The supported parameter kinds SHALL be a choice, a `#rrggbb` colour, a toggle (`on` or `off`), several-of (option values joined by `|`) and a heading that has a label and no value. A parameter MAY be shown only while named sibling parameters have given values, and MAY declare `lock: 'next-start'`.

#### Scenario: Toggle and several-of parameters
- **WHEN** a library declares a toggle and a several-of parameter
- **THEN** Settings shows them, saves their values as strings, and falls back to the declared default for an invalid saved value

#### Scenario: Heading groups parameters
- **WHEN** a library declares headings among its parameters
- **THEN** Settings shows each heading in declaration order above the parameters that follow it, and no value is saved for it

#### Scenario: Next-start lock
- **WHEN** a parameter declares `lock: 'next-start'` and its app is running
- **THEN** Settings shows it disabled, and a save that changes its value is refused until the app is stopped
