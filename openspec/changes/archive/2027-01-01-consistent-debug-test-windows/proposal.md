## Why

Debug Test windows competed with two secondary titles and differed from test to test. One layout now serves every test, and the run reports one row of dots for the whole test.

## What Changes

- Every test window shows the test name, the step as its title, the step count with one row of dots for the whole test, one status line, and the step's own controls.
- A problem shows what broke on the status line and what to do in a warning block.
- A run that ends by itself keeps its window with an outcome badge, what broke and a Close button.
- Every Debug test reports the whole-test row of substeps, not only the Quest connection test.

## Impact

- `debug-module`: window layout and result screen.
- `pc-checks`: the substeps report.
