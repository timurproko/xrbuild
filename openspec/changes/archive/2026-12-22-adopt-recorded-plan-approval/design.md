# Design

## Context

The shared delivery workflow reads `.delivery/repo.json` from the accepted default-branch snapshot. Its version 1 schema accepts `live`, `planning`, `smallChanges` and `skills`. Core's current manifest selects `smallChanges: "batch"` and no planning review, so planned core work opens a plan-only draft pull request first.

## Decisions

- Copy the MyWorkflows version 1 fixture for core byte for byte, so the manifest matches the pinned shared example and its validator test.
- Select `planning.review: "recorded-approval"`. The approved plan card for the change is its plan approval, and the change ships with its code in one pull request.
- Select `smallChanges: "separate"`. No batch pull request is open, so reversing the batch opt-in has no in-flight work to move.
- Keep `live.agentCommits: true` and do not select default folders or skills.
- Leave the caller workflow unchanged. It already forwards the `auto_merge_enabled` and `auto_merge_disabled` events the delivery workflow needs.

## Risks

- The manifest is only accepted once this change reaches the default branch. Until then, the proposed manifest on this topic branch grants no exception to its own pull request, as the draft-branch scenario states.
