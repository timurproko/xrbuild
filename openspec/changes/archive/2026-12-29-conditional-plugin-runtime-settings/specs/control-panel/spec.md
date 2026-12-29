## ADDED Requirements

### Requirement: Plugin runtime fields support conditional visibility

A plugin runtime setting MAY declare `shownWhen: { key, equals }` to show only when another runtime setting in the same manifest has that effective value. The panel SHALL compare without coercion and draw visible fields in their existing section and control style on Plugins and Settings. Visibility SHALL NOT change stored or effective runtime values. The existing config-only string shorthand SHALL retain its behavior.

#### Scenario: An engine selection opens its related setting
- **GIVEN** a tracker declares a fallback switch that depends on one option of its engine select
- **WHEN** a person chooses the matching engine in the normal settings form
- **THEN** the panel shows the ordinary fallback switch in its declared section with its current value

#### Scenario: A switch remains enabled while hidden
- **GIVEN** the person has enabled the switch for the matching engine
- **WHEN** they select the other engine and then return to the matching engine
- **THEN** the switch disappears for the other engine without changing its stored value and reappears enabled

#### Scenario: The manifest declares an invalid condition
- **WHEN** a runtime condition names itself, names no other runtime setting in the plugin, or specifies a value invalid for its controller
- **THEN** the manifest is refused with a diagnostic identifying the dependent field
