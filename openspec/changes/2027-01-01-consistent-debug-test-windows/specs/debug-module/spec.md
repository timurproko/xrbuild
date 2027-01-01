## ADDED Requirements

### Requirement: Every test window has one layout
A Debug Test window SHALL show, from top to bottom: the test's name in small text, the step's name as the large title, the step count alone (such as `2 of 5`) with one unbroken row of dots for the whole test at its right, then one status line in regular weight that says what is going on now or, when something broke, what the problem is. A timed wait SHALL show its countdown in large monospaced digits at the right of the status line, with no label. The window SHALL show no second bold title, no numbered preparation list, no Running pill and no place pill; the corner dot keeps the run's state. A step that waits with nothing for the person to do SHALL show a spinner and `Nothing to do`.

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
