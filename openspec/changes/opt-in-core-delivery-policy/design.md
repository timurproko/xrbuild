## Context

The shared resolver reads repository policy only from the verified default-branch commit. This draft is not an opt-in until its manifest lands there.

## Decisions

- Copy the documented core fixture byte for byte. Omitted app folders and skills inherit empty shared defaults.
- Keep this PR draft until prerequisite PR #236 has merged, both auto-merge events are present in the default-branch caller, and the maintainer has disabled **Allow auto-merge** under **Settings → General → Pull Requests**. Do not change settings in this change, and do not arm auto-merge for this PR.
- After both prerequisites are verified, preflight the complete body and candidate with the delivery tooling before handing off to automation. Immediately before a serialized manual merge, the maintainer reruns `delivery check-body --pr <number> --final` against the live target and verifies the setting is still off.

## Post-merge maintainer check

From a checkout at the new default-branch commit, run `delivery repo-rules --json`. Require `source.head` to equal the checked-out commit and `source.manifest` to be `.delivery/repo.json`; require `policy.live.agentCommits: true`, `policy.smallChanges: "batch"`, `policy.live.defaultFolders: []`, and `policy.skills: []`. Treat a different source commit or unavailable policy as a failed check, not as evidence of adoption.
