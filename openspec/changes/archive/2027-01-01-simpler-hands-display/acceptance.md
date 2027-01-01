# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The Display tab's Skeleton heading has an On/Off switch and no Hand Pose or mesh checkbox.
- The Display box lists Skeleton and the added mesh layer with no group headings.
- The header switch and the Skeleton checkbox stay in step, both ways.
- Adding Smoothing, Constraints or a mesh adds no row to the Display tab.
- A saved raw or layer choice opens as the matching card's Input skeleton, never another layer's skeleton.
- Layer cards show On or Off after the switch, and their remove button is a bin icon.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "simpler-hands-display",
  "sourcePr": 898,
  "archive": "openspec/changes/archive/2027-01-01-simpler-hands-display/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-simpler-hands-display/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "35bc9b795a16cd8852d6a5e2037b17822e519d7c",
  "acceptanceScenarios": [
    "The Display tab's Skeleton heading has an On/Off switch and no Hand Pose or mesh checkbox.",
    "The Display box lists Skeleton and the added mesh layer with no group headings.",
    "The header switch and the Skeleton checkbox stay in step, both ways.",
    "Adding Smoothing, Constraints or a mesh adds no row to the Display tab.",
    "A saved raw or layer choice opens as the matching card's Input skeleton, never another layer's skeleton.",
    "Layer cards show On or Off after the switch, and their remove button is a bin icon."
  ],
  "archiveDigest": "6024a765cd60f3f80e64cf51fe85b29a67a8783316726daa03f3cd29b1be06cc",
  "specDigest": "99cc37187db99bbde43fa2bc680770190ea9d809def8453a1e84d356aec54400",
  "tasksDigest": "67148399229fc23c82679461b32944038fe9527b030b2a478dabfbf840b5af8e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
