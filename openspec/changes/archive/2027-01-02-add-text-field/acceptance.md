# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A focused field in Accent draws a black well with light text, and the dictating hint carries the dot wording.
- Saying a field's name, "done", "next field", "clear the X field" or "replace it with ..." acts on the field in all five languages.
- Continue with an empty required field says what is missing and marks the field.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "add-text-field",
  "sourcePr": 931,
  "archive": "openspec/changes/archive/2027-01-02-add-text-field/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-add-text-field/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "74d12e90ca927e25a5e93fced64ef30222c9b987",
  "acceptanceScenarios": [
    "A focused field in Accent draws a black well with light text, and the dictating hint carries the dot wording.",
    "Saying a field's name, \"done\", \"next field\", \"clear the X field\" or \"replace it with ...\" acts on the field in all five languages.",
    "Continue with an empty required field says what is missing and marks the field."
  ],
  "archiveDigest": "7d044101e7d815974195c3386866a4c3871b739188f97516d25e935f62852900",
  "specDigest": "049a7221d10c901a1f0b3a8b8a6b0a9dad16950a639f6875a4263f3f0fb57f0b",
  "tasksDigest": "7d645d95b19bd66a304dc325ef9732285b368250b2da0552b8066c553716a3ce",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
