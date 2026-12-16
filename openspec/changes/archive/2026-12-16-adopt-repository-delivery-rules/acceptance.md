# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Delivery receives auto-merge enable and disable events without changing its existing permissions or check names.
- The managed agent instructions match the shared templates without adding a repository manifest or changing settings.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "adopt-repository-delivery-rules",
  "sourcePr": 236,
  "archive": "openspec/changes/archive/2026-12-16-adopt-repository-delivery-rules/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-16-adopt-repository-delivery-rules/acceptance.md",
  "finalizedDate": "2026-12-16",
  "specBaseSha": "7a90f71a3652c5cc66ae58526c7c1f58167128b7",
  "acceptanceScenarios": [
    "Delivery receives auto-merge enable and disable events without changing its existing permissions or check names.",
    "The managed agent instructions match the shared templates without adding a repository manifest or changing settings."
  ],
  "archiveDigest": "7f9c4084b4ba4951bb9e8e4901e4b2b47ac4d1520989b9694327548a9219c690",
  "specDigest": "fe4a2930c71efce868631b8247406c97dc052eac961b8b8251bba1c92358bb78",
  "tasksDigest": "04304dedd6a54da638b8105bea0cf28e6386238a4346815f3ce4a46ec97ea629",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
