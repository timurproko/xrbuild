# Proposal

## Why

The shared delivery policy now has an opt-in recorded plan approval mode. A plan approved on its plan card is the gate before code, so a planned core change can ship as one finished pull request instead of a plan-only draft first. Core also returns small changes to separate pull requests, reversing the batch opt-in.

## What Changes

- `.delivery/repo.json` becomes the shared version 1 fixture for core: live agent commits stay on, `planning.review` is `recorded-approval`, and `smallChanges` is `separate`.
- The `core-delivery-policy` requirement records the new selections and keeps the rule that the proposed manifest on a topic branch grants no exception to its own pull request.

Nothing changes for people using XR Build. The live rules, the private `.xrbuild/` workspace and the `xrbuild.dev` repository are unchanged.

## Capabilities

### Modified Capabilities

- `core-delivery-policy`: the core repository's accepted delivery policy selects recorded plan approval and separate pull requests for small changes.

## Impact

Delivery policy manifest and its OpenSpec requirement only. The shared delivery validator in MyWorkflows must already accept the `planning` key, which it does on its main branch from the merged mode change.
