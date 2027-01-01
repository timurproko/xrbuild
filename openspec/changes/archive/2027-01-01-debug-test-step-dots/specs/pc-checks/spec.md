## ADDED Requirements

### Requirement: Debug tests list the substeps of each step
Each Debug test SHALL list, for each of its steps, the questions and the instructions to act on that the step gives, in order, built from the tables the test runs. The run SHALL report the substep the step has reached and the list's length, so the Debug dialog can show them. Status lines and the launch's waiting lines are not substeps.

#### Scenario: A step reaches its substeps in order
- **WHEN** a test's step runs its real sequence with stand-in answers
- **THEN** each question and each listed instruction reaches its substep in list order, no question falls outside the list, and a substep is passed over only when the list marks it as one the run may skip

#### Scenario: A count the step learns as it starts
- **WHEN** the Quest connection test's Wi-Fi step finds that this PC remembers no Quest over Wi-Fi
- **THEN** its list starts with the setup question, and otherwise holds only the unplug and the put-on questions, fixed before the first of them is asked

#### Scenario: A question asked again
- **WHEN** a step asks the same question again, such as Eye width's comparison after Switch width
- **THEN** the step stays on that question's substep

#### Scenario: A relaunch
- **WHEN** a step relaunches its app
- **THEN** the substeps the relaunch runs again count from where it restarts, and the substeps before it stay reached
