# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The keyboard is not shown on a desktop, and shows in a headset only while a text field has the focus.
- A hand poke on a letter and a controller ray on another each type it into the field, and a press on Done leaves the field.
- The keyboard draws with the same keys in the same places in Default, Accent, Glass and Hardware.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "add-keyboard",
  "sourcePr": 938,
  "archive": "openspec/changes/archive/2027-01-02-add-keyboard/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-add-keyboard/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "d566e8f5ebca609ee9a93ab9f5e85b7f9c23ac12",
  "acceptanceScenarios": [
    "The keyboard is not shown on a desktop, and shows in a headset only while a text field has the focus.",
    "A hand poke on a letter and a controller ray on another each type it into the field, and a press on Done leaves the field.",
    "The keyboard draws with the same keys in the same places in Default, Accent, Glass and Hardware."
  ],
  "archiveDigest": "735f470d34860f123d7d9442764642650c0a33423dc389a92273fe888406c362",
  "specDigest": "f632d67deb71bb57a7e61e71cff94008b122cf4aeac7a330cb268a2c4d3ae5bd",
  "tasksDigest": "775077b5a2a8202424f3d2577d9944da141302395a58bd2f270ecd7eeb9ead86",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
