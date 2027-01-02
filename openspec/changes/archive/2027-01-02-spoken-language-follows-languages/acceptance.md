# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- With English and Russian chosen under Languages, Spoken language offers Detect automatically, English and Russian.
- Removing the chosen Spoken language from Languages shows and saves Detect automatically in the same change.
- A running app reads the default for a choice whose followed value was dropped during the run.
- A declaration with optionsFrom on another kind, naming a non-several sibling, or defaulting to a followed value is invalid.
- An older app.json with a Spoken language outside Languages opens without an error and listens with Detect automatically.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "spoken-language-follows-languages",
  "sourcePr": 968,
  "archive": "openspec/changes/archive/2027-01-02-spoken-language-follows-languages/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-spoken-language-follows-languages/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "a7a72e4a7f3b66eedbef9ca66e0ed3e938d41879",
  "acceptanceScenarios": [
    "With English and Russian chosen under Languages, Spoken language offers Detect automatically, English and Russian.",
    "Removing the chosen Spoken language from Languages shows and saves Detect automatically in the same change.",
    "A running app reads the default for a choice whose followed value was dropped during the run.",
    "A declaration with optionsFrom on another kind, naming a non-several sibling, or defaulting to a followed value is invalid.",
    "An older app.json with a Spoken language outside Languages opens without an error and listens with Detect automatically."
  ],
  "archiveDigest": "4152d5d705a71e45fa7371acc8c5e16f60b95ec2ade5483f8bbc3473d705ab0c",
  "specDigest": "d2faa036b81ed2e1784423e0942f2188908c1681622ee0233c34837aeef5725d",
  "tasksDigest": "c3a3e974646a76f8b66c3f6075698a63112b048440087fc97c1ab83bf81dc8e9",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
