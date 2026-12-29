## Why

PC checks run the panel's development host, which cannot verify whether an installed station package starts its own hand tracker. Give the same workflow a check that launches an installed package directly and records evidence from that specific run.

## What Changes

- Add an installed-package hand check to the existing PC checks menu and command line.
- Record which executable ran, its tracking status and its current `host.log` in one PC check report, including on failure.
- Use the installed package's usual data folder without clearing, moving or substituting its hand engine cache. Leave the existing panel checks unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `pc-checks`: capture startup and tracking evidence from an installed Windows package without using the panel.

## Impact

PC checks, their documentation and their automated tests. No change to the panel, package format, host or tracker.
