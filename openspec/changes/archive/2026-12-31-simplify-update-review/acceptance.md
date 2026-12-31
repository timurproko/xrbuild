# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- While Update checks, the dialog is 430 pixels wide with a spinner, a title, one line and the corner close, and no list or buttons.
- A checkout with no new changes is not listed, heading included, and nothing new or a failed check is still said in the header.
- The line under the review's title reads "Checked origin just now." with no counts.
- An expanded Details shows the description in the inset block with a copy button, scrolling inside its own height.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "simplify-update-review",
  "sourcePr": 753,
  "archive": "openspec/changes/archive/2026-12-31-simplify-update-review/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-simplify-update-review/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "aa0fe811b86118d6828bad37400bb2b60907d57b",
  "acceptanceScenarios": [
    "While Update checks, the dialog is 430 pixels wide with a spinner, a title, one line and the corner close, and no list or buttons.",
    "A checkout with no new changes is not listed, heading included, and nothing new or a failed check is still said in the header.",
    "The line under the review's title reads \"Checked origin just now.\" with no counts.",
    "An expanded Details shows the description in the inset block with a copy button, scrolling inside its own height."
  ],
  "archiveDigest": "3a83c922484284cf7f0e9d40554a161b3ef4f695e1a0b248fa78721e5e512ea5",
  "specDigest": "c79544c09d21a44f54706590a1bb62ddee800083017d6a9be1a19fe404da0ca8",
  "tasksDigest": "31d75b420d1686ee057d548eb79079d400815d256c273e56ce52dda2943f72c0",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
