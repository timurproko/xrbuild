# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The panel draws the same classes, ids and data attributes in every compared view as before the change.
- Each new component has a Design library page showing all its variants and states.
- The progress dialog Autoclose option is drawn by the Checkbox component, and the spinner by Spinner.
- A render test pins the markup of every new component and fails when its classes change.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "design-component-parts",
  "sourcePr": 556,
  "archive": "openspec/changes/archive/2026-12-25-design-component-parts/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-design-component-parts/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "e1ac84b79ea089dce485f061726765724c3f0555",
  "acceptanceScenarios": [
    "The panel draws the same classes, ids and data attributes in every compared view as before the change.",
    "Each new component has a Design library page showing all its variants and states.",
    "The progress dialog Autoclose option is drawn by the Checkbox component, and the spinner by Spinner.",
    "A render test pins the markup of every new component and fails when its classes change."
  ],
  "archiveDigest": "743673b31195ac7d9302ac7ca1271df668357217161bb3fe514243136b439e05",
  "specDigest": "0ace87749dd539e12ddb5e28aafa3b3923dc3986bc6a2a0896a145e5a7ea3084",
  "tasksDigest": "8af252805a412a2e49bfbbff8403d4e280580b89f5ddb530c12c0afdcda46228",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
