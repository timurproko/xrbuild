## MODIFIED Requirements

### Requirement: Headset preparation failures identify their cause

An unknown headset preparation failure SHALL show a short line naming the failed step, the first sentence of its reason without local paths, and how to find details.

#### Scenario: Headset package build fails
- **WHEN** a headset package preparation job fails for an otherwise unknown reason
- **THEN** the Prerequisites job window names the failed package build and shows the first useful reason without local paths in its warning block; full detail stays in the job log

#### Scenario: No reason is available
- **WHEN** headset preparation fails without a reason
- **THEN** the window retains its generic step failure message

### Requirement: Every test window has one layout
A Debug Test window SHALL show the test's name, the step's name as its title, the step count with one row of dots for the whole test, then one status line that says what is going on now or what broke. It SHALL show no second bold title, no numbered preparation list and no Running pill.

#### Scenario: The rows
- **WHEN** any test window opens
- **THEN** the name is small at the top, the step is the large title, the count is alone (such as `2 of 5`) with the dots at its right, and the status line is regular weight at 18.4px
- **AND** a timed wait shows a large monospaced countdown at the status line's right with no label, and a wait with nothing to do shows a spinner and `Nothing to do`

#### Scenario: One status line
- **WHEN** a step runs, waits, asks or fails
- **THEN** exactly one status line shows under the step count, and it changes as the run moves

#### Scenario: The dots of a long test
- **WHEN** the row of dots for the whole test does not fit the window's width
- **THEN** only the current step's dots show

#### Scenario: A problem
- **WHEN** a test is blocked or fails
- **THEN** the status line says what broke, and a warning block says what to do (amber) or what failed (red), with no icon

#### Scenario: Questions and answers
- **WHEN** a step asks a question
- **THEN** answers show as buttons 44px tall, **Other** stays highlighted while it opens **What did you see?** with **Save**, and a press that confirms keeps one primary button in its own words

#### Scenario: A run that ends by itself
- **WHEN** a run ends without **Stop**
- **THEN** its window stays with the outcome badge, what broke and **Close** as the only button, and **Stop** closes the window at once

#### Scenario: Resizing
- **WHEN** the window is scaled with its bottom-right handle
- **THEN** every row scales in proportion

#### Scenario: A failed run reaches its result
- **WHEN** a run ends in failure, even if some observations were recorded
- **THEN** the result says what failed rather than reporting successful measurements
