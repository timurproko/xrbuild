# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Update shows the existing Restarting status while the replacement worker finishes workspace plugin work and discovers its outputs.
- Both browser handoffs keep Restarting until the active app's tabs, plugin-provided platforms and console contributions finish loading.
- Ordinary page reloads, waiting for a running app and real restart failures keep their existing feedback.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "keep-update-restarting-until-ready",
  "sourcePr": 634,
  "archive": "openspec/changes/archive/2026-12-29-keep-update-restarting-until-ready/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-29-keep-update-restarting-until-ready/acceptance.md",
  "finalizedDate": "2026-12-29",
  "specBaseSha": "638ca51cbfbf1218840660a04b989bac1af5307f",
  "acceptanceScenarios": [
    "Update shows the existing Restarting status while the replacement worker finishes workspace plugin work and discovers its outputs.",
    "Both browser handoffs keep Restarting until the active app's tabs, plugin-provided platforms and console contributions finish loading.",
    "Ordinary page reloads, waiting for a running app and real restart failures keep their existing feedback."
  ],
  "archiveDigest": "3df8f458296fc9851c9d5b9eab11f4aced154b152f9ec8e0f3b35ae99856ea12",
  "specDigest": "09e7ed31114d1a63189b5061f80b06eeb5992b1397e51ec2a4618014b08fb8d4",
  "tasksDigest": "97378ea525f88073d8002e949d9040821663365cc127cd942d933701604e6ced",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
