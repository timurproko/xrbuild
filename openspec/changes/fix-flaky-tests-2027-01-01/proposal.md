## Why

5 tests failed on a pull request's first CI attempt and passed on its retry, so a pull request waits for a rerun nobody asked for.

## What Changes

- Reproduce each listed flake and find its cause, such as shared state, ordering, a timer or a race.
- Fix each cause without weakening any test, assertion, timeout or budget, and without skipping or deleting a test.
