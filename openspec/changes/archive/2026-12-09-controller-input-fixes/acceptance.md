# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- One long frame with a held thumbstick steps a Slider or Dial at most once; repeats then resume one interval later.
- A diagonal thumbstick presses only the direction of its larger axis, so stepping keeps the single rate and up-left does not cancel.
- A held trigger or squeeze released and pressed again between two frames gives a release and a new press, so a fast double press clicks twice.
- The controller-input spec states these rules and that a page declaring xrInputs.controllers false has controllers neither read nor drawn.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "controller-input-fixes",
  "sourcePr": 172,
  "archive": "openspec/changes/archive/2026-12-09-controller-input-fixes/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-09-controller-input-fixes/acceptance.md",
  "finalizedDate": "2026-12-09",
  "specBaseSha": "afb1fb173e99dcb88cf236c7eb045f3b5ce847f3",
  "acceptanceScenarios": [
    "One long frame with a held thumbstick steps a Slider or Dial at most once; repeats then resume one interval later.",
    "A diagonal thumbstick presses only the direction of its larger axis, so stepping keeps the single rate and up-left does not cancel.",
    "A held trigger or squeeze released and pressed again between two frames gives a release and a new press, so a fast double press clicks twice.",
    "The controller-input spec states these rules and that a page declaring xrInputs.controllers false has controllers neither read nor drawn."
  ],
  "archiveDigest": "56e73095bc231624f05b214af6d3ca75349b380fa9bfa78a76201892179c9251",
  "specDigest": "b42499c0783b1abff61bf579201ec85ec8e81060501998933c0892b45cf7a4c9",
  "tasksDigest": "eace0cd80072e2bbef595fff1b2d42f5fcc3d8775d1de48b86905d46ed34235a",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
