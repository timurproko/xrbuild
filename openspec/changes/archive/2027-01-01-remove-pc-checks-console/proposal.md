# Remove the console PC check scripts

## Why

The PC checks ran from a console script and from Debug Tests. Debug Tests now runs every check, with its steps, results
and one ZIP for each run, so the console script duplicates it. Its command-line options (`--seconds`, `--render`,
`--tracking`, `--step` and `--file`) are not offered in Debug Tests, and the person chose Debug Tests as the only route.

## What Changes

- `tools/pc-checks/pc-checks.mjs` and `pc-checks.cmd` are removed. Every check the script ran is in Debug Tests under the
  same command ID, from the same check list, so no check is left without a route.
- Debug Tests offers every check, and a new check is added to Debug Tests, never to a script.
- A check's log goes into its Debug Tests run folder, not beside the script.
- The window behaviour of the script (waiting for Enter, opening Explorer) is removed.

## Impact

Affects `pc-checks`. The modules Debug Tests runs (`engine.mjs` and the modules it imports) stay. Tests start checks
in-process through `tools/pc-checks/fixtures/check-options.mjs`.
