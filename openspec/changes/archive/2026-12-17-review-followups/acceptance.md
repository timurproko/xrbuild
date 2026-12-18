# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Jobs Clear removes terminal history without displacing Update recovery, and a delayed list response cannot revive cleared jobs.
- Dismissing Update Retry progress exposes queued notices without cancelling the job or reopening progress on late acknowledgement.
- Confirming Update after prerequisite setup opens fresh progress and preserves Retry on failure.
- A receipt notification during a rejected passive read gets a fresh read without extending the existing action deadline.
- The documented runtime hook clears closed-shadow input while preserving key guards and safely allows synchronous runtime disposal.
- Settings lists all kept Reset files and their reasons for the affected app, even when reloading settings fails.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "review-followups",
  "sourcePr": 243,
  "archive": "openspec/changes/archive/2026-12-17-review-followups/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-17-review-followups/acceptance.md",
  "finalizedDate": "2026-12-17",
  "specBaseSha": "1db5131c42ac0a14075033f91edd225a5609b959",
  "acceptanceScenarios": [
    "Jobs Clear removes terminal history without displacing Update recovery, and a delayed list response cannot revive cleared jobs.",
    "Dismissing Update Retry progress exposes queued notices without cancelling the job or reopening progress on late acknowledgement.",
    "Confirming Update after prerequisite setup opens fresh progress and preserves Retry on failure.",
    "A receipt notification during a rejected passive read gets a fresh read without extending the existing action deadline.",
    "The documented runtime hook clears closed-shadow input while preserving key guards and safely allows synchronous runtime disposal.",
    "Settings lists all kept Reset files and their reasons for the affected app, even when reloading settings fails."
  ],
  "archiveDigest": "767dc43de3d786221a0078b2d389dca79be099a614d7dd94e12a3d13dbfcbaac",
  "specDigest": "47e3fac1455b4abe108fd82f0a3287bbfaadd837e8eb4e52d91defba757eb867",
  "tasksDigest": "f2da8af2ade3b61b699cfad5be7dbdeba68a1a4e7c6ee88cbe456e232258725b",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
