# Spec Delta

## ADDED Requirements

### Requirement: Platform parameters extend Run by declaration alone

Adding an admitted switch or dropdown to a platform's public Run declaration SHALL automatically extend its fields, Run adjustment dialog, persistence, restore, Custom comparison, defaults and summary chips. Conditions, labels and order SHALL come from the declaration, without parameter-specific consumer changes. Existing platform behavior and wording SHALL remain unchanged.

#### Scenario: New conditional controls
- **WHEN** a discovered public packager declares a new switch and a dropdown whose visibility depends on that switch
- **THEN** Run and its adjustment dialog use the declared labels, options, defaults, order and visibility condition
- **AND** a visible true switch emits only its label, a false or hidden switch emits nothing, and a visible dropdown emits its selected value label

#### Scenario: Shared Save preset dialog stays unchanged
- **WHEN** the person saves the current declared Run values as a new preset
- **THEN** the unchanged Save preset dialog keeps its title, Save to and Name fields, and disabled Save until a nonblank name is entered
- **AND** parameter fields remain on Run and in the Run adjustment dialog, not inside Save preset

#### Scenario: Real preset persistence and restore
- **WHEN** the person saves both parameters with non-default values, reloads the page, changes either value and reapplies the saved preset
- **THEN** the preset survives workspace storage and reload, each edit makes the selection Custom, and applying restores both values and their chips in the checked owner's namespace
- **AND** reset uses declared defaults without affecting another platform's settings

#### Scenario: Missing display cache entry has no inherited label
- **WHEN** a saved display has a prototype-property name, no installed provider and no own cached name
- **THEN** its chip uses the saved raw display ID rather than an inherited property
- **AND** an own cached provider name still supplies the existing loading fallback
