## MODIFIED Requirements

### Requirement: Build dialogs show progress in their title

While a package build, source export, package setup, rebuild or prerequisite install runs, its progress dialog SHALL show the step its own output reports after the title: the package pipeline stage as a step of four, or the latest counted install step. Percentages and times SHALL stay in the log. With no step of a known total the title SHALL show no progress, and a finished job SHALL show none. A running package build SHALL be titled Building, like Starting and Updating.

#### Scenario: Package build reaches a pipeline stage
- **WHEN** a running package build logs its verify stage
- **THEN** the dialog title reads Building (3/4)

#### Scenario: Output reports a percentage
- **WHEN** the latest progress line of a running rebuild ends with (35%)
- **THEN** the dialog title shows Rebuilding with no percentage, and the line stays in the log

### Requirement: Package jobs keep their pipeline stage
A package job SHALL keep its pipeline stage apart from its output lines, so its dialog title shows that stage as a step of four for the whole stage, however much the stage logs.

#### Scenario: The packager writes one line per archive entry
- **WHEN** a running package build in its target stage has logged thousands of archive entry lines since it entered that stage
- **THEN** the dialog title still reads Building (4/4)

### Requirement: The package dialog names the current activity
While a package build runs, its dialog subtitle SHALL name the activity its latest progress line reports, with the count of its total where known, such as Staging files: 12,400 of 22,900; without a current activity it SHALL name the pipeline stage. A packager's bracketed archive entries SHALL count as Writing the archive only in the target stage. Progress SHALL reach open pages at most once a second, always including its latest value.

#### Scenario: The packager writes the archive
- **WHEN** the latest line of a running package build in its target stage is the archive entry `[17938/22186]  22.2%  839 MB  6 MB/s  ~490 s left  files/…`
- **THEN** the subtitle reads Writing the archive: 17,938 of 22,186 and the title Building (4/4)
