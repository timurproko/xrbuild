## MODIFIED Requirements

### Requirement: Shipped controller schemas are built-in Headset Run presets

Headset Run SHALL list Default, Left-handed mirror and Trigger only before saved presets on a fresh workspace. Shipped values carry only controller bindings. Saving to a shipped preset SHALL keep its identity, name and position, store only a workspace override and leave the shipped values intact. The menu SHALL allow restoring the shipped values without removing the row. Browser and Desktop have no built-in Run presets.

#### Scenario: A workspace without a schema store
- **WHEN** a Headset app's Run presets menu opens in a workspace with no controller schema store and no saved presets
- **THEN** it lists Default, Left-handed mirror and Trigger only, and no file is written

#### Scenario: Choose a built-in preset
- **WHEN** the person chooses an unmodified Left-handed mirror after changing another Headset value
- **THEN** the app's Headset Run values hold the mirror bindings alone, the other value is back to its default, and the menu marks Left-handed mirror after a reload

#### Scenario: Save over a shipped preset
- **WHEN** the person chooses Default in Save to and saves the current Headset Run values
- **THEN** the menu still lists one Default at the same position, using the saved workspace values after a reload or an XR Build update
- **AND** applying Default copies the saved values to the app's Headset Run settings without editing the shipped preset or controller schema store

#### Scenario: Restore a shipped preset
- **WHEN** the person uses Restore shipped preset from the overridden Default row's context menu
- **THEN** the workspace override is removed and the row at that position again applies the shipped bindings
- **AND** existing app working settings remain unchanged until the person applies a choice

#### Scenario: Built-in presets cannot change
- **WHEN** a request renames a shipped preset, deletes an unmodified shipped preset, or adds or renames a saved preset to a shipped name
- **THEN** the request is refused and the library is unchanged
- **AND** the row does not offer Rename or Delete

#### Scenario: Duplicate a built-in preset
- **WHEN** the person duplicates Default under a new name
- **THEN** the library gains a saved preset with the values currently offered by Default

#### Scenario: Reorder mixed Headset presets
- **WHEN** a reorder names all current presets exactly once at the expected library revision
- **THEN** the menu keeps that order across reads without writing the working settings or changing any preset's values
