## Why

Nightly CI failed on the default branch at `6af0901` (https://github.com/timurproko/xrbuild/actions/runs/51748922779). Failed: `Host build and tests`, `Control-panel tests 5/6`. This change starts from the recorded evidence instead of the failure email.

## What Changes

- Reproduce the failure from the recorded jobs, steps and logs, and identify the introducing change or environmental cause.
- Fix the cause without weakening assertions, budgets, timeouts or coverage.
