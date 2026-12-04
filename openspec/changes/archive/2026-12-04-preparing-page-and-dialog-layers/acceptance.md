# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Opening the panel address during a development launch shows a Preparing card with the step and a growing file count.
- The Preparing page loads the panel at the opened path by itself once the panel answers on that address.
- A failed preparation shows its reason on the page, and the command exits as before.
- The Hands dialog on the Apps page shows Add layer and the empty note for a preset without layers.
- A filter or hand mesh added or removed in the dialog is saved to that preset and updates the Display row.
- The Hands page Layers tab looks and behaves as before, now built by the module the dialog uses.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "preparing-page-and-dialog-layers",
  "sourcePr": 127,
  "archive": "openspec/changes/archive/2026-12-04-preparing-page-and-dialog-layers/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-04-preparing-page-and-dialog-layers/acceptance.md",
  "finalizedDate": "2026-12-04",
  "specBaseSha": "7a46f71d0de08dcc3436d604f721b84059151751",
  "acceptanceScenarios": [
    "Opening the panel address during a development launch shows a Preparing card with the step and a growing file count.",
    "The Preparing page loads the panel at the opened path by itself once the panel answers on that address.",
    "A failed preparation shows its reason on the page, and the command exits as before.",
    "The Hands dialog on the Apps page shows Add layer and the empty note for a preset without layers.",
    "A filter or hand mesh added or removed in the dialog is saved to that preset and updates the Display row.",
    "The Hands page Layers tab looks and behaves as before, now built by the module the dialog uses."
  ],
  "archiveDigest": "e8893b6e828a2262c76ba21f30fbabbbee998990971e9c5402ff3e45af141153",
  "specDigest": "d163817731504e6bdd7cf4b4d30ef7ce5fbf8bf3bf220902f6e48c19c9812083",
  "tasksDigest": "3c01bb8b81494646389f938c8e96618dc4f2c68f6d2f95917b22b3b17c3ebc29",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
