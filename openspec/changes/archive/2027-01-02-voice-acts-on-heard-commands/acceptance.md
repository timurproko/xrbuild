# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Saying Quantity 10 on the Review step sets Quantity to 10 in English, Russian, Ukrainian, Polish and German.
- Saying Cancel in the order window closes it and changes nothing else, in all five languages.
- Saying step number three opens the Card step when it is reached, and says why when it is not.
- In a text field, next moves to the following field and then presses Continue; back moves to the previous field.
- In a text field, delete the last word removes one word, undo restores it, and ordinary sentences are never changed.
- Naming Card style with a value while writing leaves the field and sets it; an unclear value asks and writes nothing.
- A commands model guess never places the order; saying Place order does.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "voice-acts-on-heard-commands",
  "sourcePr": 974,
  "archive": "openspec/changes/archive/2027-01-02-voice-acts-on-heard-commands/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-voice-acts-on-heard-commands/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "dc224429996a1ea6d3b47502e113d6a28d558128",
  "acceptanceScenarios": [
    "Saying Quantity 10 on the Review step sets Quantity to 10 in English, Russian, Ukrainian, Polish and German.",
    "Saying Cancel in the order window closes it and changes nothing else, in all five languages.",
    "Saying step number three opens the Card step when it is reached, and says why when it is not.",
    "In a text field, next moves to the following field and then presses Continue; back moves to the previous field.",
    "In a text field, delete the last word removes one word, undo restores it, and ordinary sentences are never changed.",
    "Naming Card style with a value while writing leaves the field and sets it; an unclear value asks and writes nothing.",
    "A commands model guess never places the order; saying Place order does."
  ],
  "archiveDigest": "cea96a18aeed2d02180db2fe44af6abbc9274cc53108954fbd3805053aabc525",
  "specDigest": "7edffd1dd4912f04789e9e588cd1c01a484c9dc71c9e21d89bbca827412e668f",
  "tasksDigest": "2c9b0f9259370cab8c18d64d229ca1659fd1ea6c40d9251f5ec70c4df7fed116",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
