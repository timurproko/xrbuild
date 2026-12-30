# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A wake is credited only when one attempt shows an asleep first reading, an acknowledged put-on, an awake reading, one launch, an admitted page and a hand-back in order.
- A hand-back caused only by the check's own Stop, an unacknowledged put-on or a page opened by a retry leaves the attempt not qualified.
- Page admission, manual Enter and a confirmed draw are separate result lines.
- The survival line never claims a second sleep and keeps a wearer's answer when the run ends after it.
- Survival is not measured only when the run ended during the wait or before a draw.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "wake-check-attempt-evidence",
  "sourcePr": 669,
  "archive": "openspec/changes/archive/2026-12-29-wake-check-attempt-evidence/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-29-wake-check-attempt-evidence/acceptance.md",
  "finalizedDate": "2026-12-29",
  "specBaseSha": "80d4f4eaae0e2d5b93fe41ff866673d5b03e166a",
  "acceptanceScenarios": [
    "A wake is credited only when one attempt shows an asleep first reading, an acknowledged put-on, an awake reading, one launch, an admitted page and a hand-back in order.",
    "A hand-back caused only by the check's own Stop, an unacknowledged put-on or a page opened by a retry leaves the attempt not qualified.",
    "Page admission, manual Enter and a confirmed draw are separate result lines.",
    "The survival line never claims a second sleep and keeps a wearer's answer when the run ends after it.",
    "Survival is not measured only when the run ended during the wait or before a draw."
  ],
  "archiveDigest": "563aa2324172d3ab5ac13ba1cb866d7f57d0ba1c26b024e10e1a9c03807cc723",
  "specDigest": "64cb125dd7902ecdbd27833c1002d1d8b372cf6962ffeb3b3bff17c073739cd4",
  "tasksDigest": "ca6d1b59014675118e7ae980731a4a78d2d9a0b951f39ad2a24626fefe4c11a3",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
