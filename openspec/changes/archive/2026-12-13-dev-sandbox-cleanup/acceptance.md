# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Development signing identities live in the original home's keys/dev store and survive every sandbox wipe and backup expiry.
- Orphaned development sandboxes and expired backups are removed automatically; in-use or unknown sandboxes are kept with a named reason.
- Every kept or failed cleanup item is recorded in the private ledger, retried, and listed by pnpm cleanup:pending.
- Repository tests and native checks run inside one owned scratch run that is removed afterwards unless keep is requested.
- A guard refuses new direct temporary-folder allocations outside the shared test helper and reviewed production entries.
- Explicit cleanup keeps a test run while its runner, its recorded test process or a recent write shows it is in use.
- Publication, source and package job stages are removed when their job ends, including failure and cancellation.
- Owned workspace generations keep only the current one plus one rollback or failed diagnostic, and readers hold leases.
- The local publisher keeps its newest three releases plus live, requested and read ones, and never reuses a pruned version.
- Managed plugin downloads share one verified blob per hash; tampered, tracked or unknown trees and blobs are kept.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "dev-sandbox-cleanup",
  "sourcePr": 209,
  "archive": "openspec/changes/archive/2026-12-13-dev-sandbox-cleanup/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-13-dev-sandbox-cleanup/acceptance.md",
  "finalizedDate": "2026-12-13",
  "specBaseSha": "e810c4e36e6d03b7a4e9081ceb1316c9d9f4887f",
  "acceptanceScenarios": [
    "Development signing identities live in the original home's keys/dev store and survive every sandbox wipe and backup expiry.",
    "Orphaned development sandboxes and expired backups are removed automatically; in-use or unknown sandboxes are kept with a named reason.",
    "Every kept or failed cleanup item is recorded in the private ledger, retried, and listed by pnpm cleanup:pending.",
    "Repository tests and native checks run inside one owned scratch run that is removed afterwards unless keep is requested.",
    "A guard refuses new direct temporary-folder allocations outside the shared test helper and reviewed production entries.",
    "Explicit cleanup keeps a test run while its runner, its recorded test process or a recent write shows it is in use.",
    "Publication, source and package job stages are removed when their job ends, including failure and cancellation.",
    "Owned workspace generations keep only the current one plus one rollback or failed diagnostic, and readers hold leases.",
    "The local publisher keeps its newest three releases plus live, requested and read ones, and never reuses a pruned version.",
    "Managed plugin downloads share one verified blob per hash; tampered, tracked or unknown trees and blobs are kept."
  ],
  "archiveDigest": "f947f0dd6fe5a1e4b9d10b94a4853d6a968a6747725bd7007edceaf4f11033c6",
  "specDigest": "d4a6d7d3ec8aa636ad2a4d754528582f16409e9dfde6d160c655fb3f5b96b7a8",
  "tasksDigest": "16b6539656801170e4ec6de53096373fa3cb2d87ee79b799b3a46f5fd36dcf1a",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
