## ADDED Requirements

### Requirement: Sections can be small tabs of the App tab

A section in `appSettingSections` MAY add `subtab: true`. With at least one, Application's first tab SHALL show small tabs at its top: General with the settings no section names, left out when empty, then each `subtab` section in its listed order. Other sections SHALL stay tabs of their own. Each small tab's settings SHALL stay drawn while another is shown, so they save, change live and return at Stop as before.

#### Scenario: General and Audio
- **WHEN** an app declares Layout and Lighting with no section and a section Audio with `subtab: true` holding Master volume and Music
- **THEN** the App tab shows the small tabs General, with Layout and Lighting, and Audio, with Master volume and Music, in both the folded and expanded card

#### Scenario: A pick is kept in this browser
- **WHEN** the person picks Audio and opens the app again in the same browser
- **THEN** Audio is shown, and before any pick, or with a kept small tab that no longer exists, the first small tab is shown without changing what is kept

#### Scenario: A setting with an error
- **WHEN** a setting in a small tab has an error
- **THEN** that small tab and the App tab show a warning dot

#### Scenario: No subtab section
- **WHEN** an app's sections have no `subtab`
- **THEN** Application shows its tabs as before, with no small tabs

## MODIFIED Requirements

### Requirement: Apps group their settings into sections

Application's sections SHALL be General, holding the app's own settings that no declared section names, then each section the manifest declares in `appSettingSections`, in its order, then each library's parameters, then Controllers. Sections marked `subtab` SHALL instead be small tabs of the first section, after General. A section with no applicable controls SHALL be omitted. The panel reads `appSettingSections`; the app's runtime never receives it.

#### Scenario: Declared sections
- **WHEN** an app that consumes UI Kit declares a Layout setting and a Sound section holding its Music and Volume settings
- **THEN** Application shows General with Layout, Sound with Music and Volume, then UI Kit, and folded it shows them as the tabs General, Sound and UI Kit

#### Scenario: No declared sections
- **WHEN** an app declares settings and no `appSettingSections`
- **THEN** Application shows all of them under General

### Requirement: App setting sections are validated

A manifest MAY declare at most 8 app setting sections. Each SHALL have only a plain-text label of 1 to 32 characters other than General, unique regardless of case, the IDs of one or more declared settings, each in one section only, and optionally `subtab`, which SHALL be `true` when present. Manifest validation SHALL refuse any other list.

#### Scenario: Invalid sections
- **WHEN** a manifest's `appSettingSections` names an undeclared setting, repeats a setting or a label, or uses the label General
- **THEN** manifest validation refuses it with guidance and the stored manifest is unchanged

#### Scenario: Invalid subtab
- **WHEN** a section's `subtab` is anything but `true`, or a section has a key other than `label`, `settings` and `subtab`
- **THEN** manifest validation refuses it, naming the field
