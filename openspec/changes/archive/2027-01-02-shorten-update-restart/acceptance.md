# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Unfinished host status reads resume against the selected worker without blocking the warm handoff.
- Other requests retain ordinary draining and exclusive service ownership during warm transfer.
- Revision reads and workspace continuation checks retain their original activation ordering.
- Component readiness retains the full check because the measured content proof was slower.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "shorten-update-restart",
  "sourcePr": 934,
  "archive": "openspec/changes/archive/2027-01-02-shorten-update-restart/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-shorten-update-restart/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "74d12e90ca927e25a5e93fced64ef30222c9b987",
  "acceptanceScenarios": [
    "Unfinished host status reads resume against the selected worker without blocking the warm handoff.",
    "Other requests retain ordinary draining and exclusive service ownership during warm transfer.",
    "Revision reads and workspace continuation checks retain their original activation ordering.",
    "Component readiness retains the full check because the measured content proof was slower."
  ],
  "archiveDigest": "ab9bf82fba0ecd774ee54a7f840ebdb724631a32229449602ad837f283e542e4",
  "specDigest": "357fd3edd9baab2ee317b45d1bc3679c4b5b0e62c1a67fa6078076447043ecd7",
  "tasksDigest": "b999516db6f71fb0c6fe2774230b89d7b54f61418a332847f6d2f9ad5d8acb44",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
