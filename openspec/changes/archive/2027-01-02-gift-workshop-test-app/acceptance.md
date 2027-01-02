# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The Gift Workshop shows six steps and a completion, each usable by press or poke, and Continue without a gift says to choose one.
- Every control and step answers to voice in English, Russian, Ukrainian, Polish and German, and a spoken pass runs from the gift to the placed order and Start again.
- A focused field shows Writing in its name in the voice pill and the keyboard under it; Done leaves the field and hides the keyboard.
- The phrase replay holds 150 phrases in five languages.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "gift-workshop-test-app",
  "sourcePr": 955,
  "archive": "openspec/changes/archive/2027-01-02-gift-workshop-test-app/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-gift-workshop-test-app/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "9ca5622e81b00474f4473935e651888513f1c25f",
  "acceptanceScenarios": [
    "The Gift Workshop shows six steps and a completion, each usable by press or poke, and Continue without a gift says to choose one.",
    "Every control and step answers to voice in English, Russian, Ukrainian, Polish and German, and a spoken pass runs from the gift to the placed order and Start again.",
    "A focused field shows Writing in its name in the voice pill and the keyboard under it; Done leaves the field and hides the keyboard.",
    "The phrase replay holds 150 phrases in five languages."
  ],
  "archiveDigest": "65fd57e8450f02fe29ea95baeb03193d42bbcd85f374c8f5bd33cd37abb225aa",
  "specDigest": "d1893742cfc05761befc68d67fab54c050e4b6feb0502decbbd19e54a467b4d2",
  "tasksDigest": "42cd88323c38bf909d892aa57a2772b98b5193cddfc35de6250a0c394ca798f3",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
