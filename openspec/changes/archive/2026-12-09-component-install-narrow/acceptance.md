# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- A plugin-file Rebuild takes 13.3 s instead of 24.1 s (benchmark medians, same session); application components 10.8 s instead of 20.6 s.
- In units scope a component install from a complete store holds only the plugin packages, their workspace dependencies and their packages.
- A narrowed install still refuses a lock file that does not match any app manifest, and every bundled plugin service module imports from it.
- An incomplete or damaged store, a failed narrowed install and whole scope install everything, as before.
- A component rebuild computes its plan once and rechecks its inputs once, and an edit during it still fails the rebuild.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "component-install-narrow",
  "sourcePr": 160,
  "archive": "openspec/changes/archive/2026-12-09-component-install-narrow/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-09-component-install-narrow/acceptance.md",
  "finalizedDate": "2026-12-09",
  "specBaseSha": "fa6e754cc2f19db952649d2f9734d240ef0d0a7d",
  "acceptanceScenarios": [
    "A plugin-file Rebuild takes 13.3 s instead of 24.1 s (benchmark medians, same session); application components 10.8 s instead of 20.6 s.",
    "In units scope a component install from a complete store holds only the plugin packages, their workspace dependencies and their packages.",
    "A narrowed install still refuses a lock file that does not match any app manifest, and every bundled plugin service module imports from it.",
    "An incomplete or damaged store, a failed narrowed install and whole scope install everything, as before.",
    "A component rebuild computes its plan once and rechecks its inputs once, and an edit during it still fails the rebuild."
  ],
  "archiveDigest": "1630c38f4e5be9a2ec2e0c437e990fc8252809785ad8e91b6405ced20af6a0ad",
  "specDigest": "d2bac7708cafbe50b867251c7fe32fdfc25af623f9c6eb0f91c216bcb9b8caf0",
  "tasksDigest": "71d9452347adf290363226ab619f92bca81a30c91c31ab47976785184c6a1331",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
