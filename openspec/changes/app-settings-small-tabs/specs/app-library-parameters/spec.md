## ADDED Requirements

### Requirement: A library can group its parameters into small tabs

A library heading MAY add `subtab: true`. Each such heading SHALL be one small tab of the library's section holding the parameters after it up to the next one; other headings SHALL stay sub-headings, and parameters before the first SHALL stay above the small tabs, always shown. `subtab` SHALL be allowed only on a heading, only as `true`, without `when`, at most 8 times per library.

#### Scenario: Small tabs under a pinned setting
- **WHEN** a library declares Voice control, then the headings General and Audio with `subtab: true`, and a plain heading Understanding after General's first setting
- **THEN** its section shows Voice control above the small tabs General and Audio, and General shows Understanding as a sub-heading

#### Scenario: Hidden small tab keeps its settings live
- **WHEN** the app runs while Audio, holding a next-start setting, is not shown
- **THEN** that setting is locked all the same, and Stop unlocks it and restores the saved values

#### Scenario: A chosen microphone is not connected
- **WHEN** the microphone chosen in a small tab is not connected
- **THEN** that small tab and the library's tab show a warning dot

#### Scenario: A pick is kept per library
- **WHEN** the person picks a library's Audio small tab
- **THEN** this browser keeps it for that library alone, and shows the first small tab while none is kept or the kept one is gone

#### Scenario: Invalid subtab declaration
- **WHEN** a library marks `subtab` on a parameter that is not a heading, as anything but `true`, on a heading with `when`, or on more than 8 headings
- **THEN** the declaration is invalid in both the runtime's check and the panel's manifest validation
