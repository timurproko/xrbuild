# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A provider hand with a joint score of 1.0408 is admitted by the worker and published with that score unchanged.
- Raw hand publications record a frame with a joint score of 1.0408 as intact, not as a gap.
- The Hands page check, recorded hand input and the Input recorder accept the rig recording's frames whose scores are above 1.
- A joint score of 2, below 0 or not finite is still refused wherever it was refused before.
- The reviewed prerequisite producer pin matches the changed native sources, with a review note.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "admit-tracker-scores-over-one",
  "sourcePr": 551,
  "archive": "openspec/changes/archive/2026-12-25-admit-tracker-scores-over-one/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-admit-tracker-scores-over-one/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "258c963a613269d2a585639fe3d56bc1f36bbab5",
  "acceptanceScenarios": [
    "A provider hand with a joint score of 1.0408 is admitted by the worker and published with that score unchanged.",
    "Raw hand publications record a frame with a joint score of 1.0408 as intact, not as a gap.",
    "The Hands page check, recorded hand input and the Input recorder accept the rig recording's frames whose scores are above 1.",
    "A joint score of 2, below 0 or not finite is still refused wherever it was refused before.",
    "The reviewed prerequisite producer pin matches the changed native sources, with a review note."
  ],
  "archiveDigest": "9cae725eb7492266d6fd4326b411d2073f27770a4e08c8a273916510f18d0d38",
  "specDigest": "d2a6061cc897f54c56bdbb03dcf67843e87d7ecad77597b7ff636587d9bb4223",
  "tasksDigest": "fbe17823c46098be6a3a5c07b05872753f26615187c0efdd592321606a8be694",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
