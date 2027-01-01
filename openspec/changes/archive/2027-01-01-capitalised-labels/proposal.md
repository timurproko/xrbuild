# Proposal

## Why

Labels read inconsistently: some start with a capital, others with a small letter, and the small openers (output, report, Details) differed in form. One rule and one opener make the panel read the same everywhere.

## What Changes

- Every label starts with a capital letter; values (ids, file names, units, addresses, names) keep their spelling.
- Status words come from one design-system list, with a Status words page in Design.
- Every small opener with a chevron is the shared Disclosure component.
- A check fails on a shown label that starts with a small letter.

## Capabilities

### Modified Capabilities

- `control-panel`: capitalised labels, shared opener.
- `debug-module`: the header lifecycle status is capitalised.

## Impact

Control-panel UI, embedded plugin pages, Design examples, docs and tests that read shown words.
