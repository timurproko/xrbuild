# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- `pnpm panel:dev:clean` removes a test run whose process has exited, even when Windows refuses its process id.
- The wipe and the scratch sweep keep a test run whose recorded process still runs.
- The hand transport, hand provider worker and hand acquisition CI steps keep their scratch under the runner temp folder.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "wipe-process-liveness",
  "sourcePr": 826,
  "archive": "openspec/changes/archive/2027-01-01-wipe-process-liveness/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-wipe-process-liveness/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "fcef2f646a0fc21206bc74b673d393b6471dfea1",
  "acceptanceScenarios": [
    "`pnpm panel:dev:clean` removes a test run whose process has exited, even when Windows refuses its process id.",
    "The wipe and the scratch sweep keep a test run whose recorded process still runs.",
    "The hand transport, hand provider worker and hand acquisition CI steps keep their scratch under the runner temp folder."
  ],
  "archiveDigest": "3c7f58e35fd2b09c8e7609bab63f69480a84f4cea36c53993e4ffe493d273d68",
  "specDigest": "f9f26c07953257bfb911d4b766223bd9bcbf532e99071cbffc05ae47ddd8bf23",
  "tasksDigest": "60bd21354fe42534d35587a2ddfaa2be017b8b1afab95a9f06763002d67a7792",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
