## ADDED Requirements

### Requirement: The design system defines tiered tokens

`design-system.css` SHALL define every visual value of the control panel as a custom property in primitive, semantic and component tiers. Semantic tokens SHALL be mapped from primitives per light, dark and system theme, and the names used before the tiers SHALL remain as aliases of semantic tokens.

#### Scenario: A theme remaps semantic tokens only

- **WHEN** the dark theme is applied
- **THEN** only semantic tokens differ from the light mapping, every old name resolves to the value it had before, and rules read no palette colour directly

### Requirement: Panel stylesheets use tokens

The panel stylesheets and the shared height transition SHALL use tokens, not literal colours, radii, shadows, z-indexes, durations or font sizes. Rules that name one page's own ids or classes SHALL live in that page's stylesheet; shared chrome such as the panel menu, status bar and console drawer, and components used by several pages, stay in `design-system.css`.

#### Scenario: A literal is added to a panel stylesheet

- **WHEN** a panel stylesheet gains a literal colour, radius, shadow, z-index, duration or font size outside a token definition
- **THEN** the design token test fails and names the file and value

### Requirement: The design gallery shows the tokens

The design gallery SHALL offer a Design tokens case that lists each tier with its light and dark mapping and the value in use.

#### Scenario: Open the tokens case

- **WHEN** the person opens `/design?case=tokens`
- **THEN** the primitive colour, primitive scale, semantic with aliases and component states each list their tokens
