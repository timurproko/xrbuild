## MODIFIED Requirements

### Requirement: Shipped controller schemas are built-in Headset Run presets

Headset Run SHALL list Default, Left-handed mirror and Trigger only before saved presets on a fresh workspace. Built-ins carry only shipped bindings; the library can store their display order but never their values. They can be applied, duplicated and moved, but cannot be renamed, overwritten, deleted or have their names reused. Browser and Desktop have no built-in presets.

#### Scenario: A workspace without a schema store
- **WHEN** a Headset app's Run presets menu opens in a workspace with no controller schema store and no saved presets
- **THEN** it lists Default, Left-handed mirror and Trigger only, and no file is written

#### Scenario: Choose a built-in preset
- **WHEN** the person chooses Left-handed mirror after changing another Headset value
- **THEN** the app's Headset Run values hold the mirror bindings alone, the other value is back to its default, and the menu marks Left-handed mirror after a reload

#### Scenario: Built-in presets cannot change
- **WHEN** a request renames, overwrites or deletes a built-in preset, or adds or renames a saved preset to a built-in name
- **THEN** the request is refused and the library is unchanged
- **AND** the menu offers no Rename or Delete for a built-in preset, and Save preset does not list it as a target

#### Scenario: Duplicate a built-in preset
- **WHEN** the person duplicates Default under a new name
- **THEN** the library gains a saved preset with Default's bindings

#### Scenario: Reorder mixed Headset presets
- **WHEN** a reorder names all current presets exactly once at the expected library revision
- **THEN** the menu keeps that order across reads without writing the working settings or changing any preset's values
