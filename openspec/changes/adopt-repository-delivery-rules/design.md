## Context

The delivery resolver consumes only an accepted manifest at the verified origin default-branch commit. A task checkout can validate a proposed manifest, but it does not gain permissions or batching from its own proposal.

## Goals / Non-Goals

- Use the exact core fixture from the installed shared workflow and regenerate managed instructions with `delivery instructions --apply`.
- Leave app-folder inference, the skill catalog, repository permissions, protection, and the separate workspace out of scope.

## Decisions

1. Treat the caller update as a separate prerequisite. The default-branch caller must already forward `auto_merge_enabled` and `auto_merge_disabled` via `pull_request_target.types`; the prerequisite update retains existing permissions and all other event and job wiring. A caller change present only on a topic branch does not satisfy this gate.
2. The maintainer disables **Allow auto-merge** in repository settings and keeps it off. If it is on or unverified, stop before opt-in. The event check detects arming but cannot stop a merge already underway.
3. Refresh only managed instruction files through the CLI; copy the manifest byte for byte from the documented core fixture. Use `delivery instructions` and `delivery check-body` for the candidate, and use `delivery repo-rules --json` for the accepted default-branch snapshot. The resolver is expected to show shared defaults until the opt-in has merged.

## Rollout

After plan approval and both prerequisites are verified, refresh the instructions, then add and validate the policy in this draft. Leave readiness to the delivery bot and merging to the maintainer. The maintainer serializes the policy merge with other target changes, rechecks that auto-merge is off, and runs `delivery check-body --pr <number> --final` immediately before merging.
