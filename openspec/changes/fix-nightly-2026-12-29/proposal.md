## Why

Nightly CI failed on the default branch at `b338eb1` (https://github.com/timurproko/xrbuild/actions/runs/52480350781). Failed: `Node tests`, `Control-panel tests 2/6`, `Control-panel tests 6/6`. This change starts from the recorded evidence instead of the failure email.

## What Changes

- Reproduce the failure from the recorded jobs, steps and logs, and identify the introducing change or environmental cause.
- Fix the cause without weakening assertions, budgets, timeouts or coverage.
