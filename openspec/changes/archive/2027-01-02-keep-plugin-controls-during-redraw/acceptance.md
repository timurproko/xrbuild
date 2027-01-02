# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- An open plugin dropdown stays under the pointer and still accepts a click on either page after a fresh inventory arrives.
- Picking an item does not overwrite a newer saved value in another field.
- A plugin source chosen from the dropdown stays selected until it is submitted.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "keep-plugin-controls-during-redraw",
  "sourcePr": 949,
  "archive": "openspec/changes/archive/2027-01-02-keep-plugin-controls-during-redraw/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-keep-plugin-controls-during-redraw/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "8dc8556d1139079e7cae98e5b45c96689ff8f26d",
  "acceptanceScenarios": [
    "An open plugin dropdown stays under the pointer and still accepts a click on either page after a fresh inventory arrives.",
    "Picking an item does not overwrite a newer saved value in another field.",
    "A plugin source chosen from the dropdown stays selected until it is submitted."
  ],
  "archiveDigest": "2422376f40f1e89ad7461a943377abc24c37ec7f9a8715c311f04b54cd8ec2ed",
  "specDigest": "152c258b6171270181897a007fe3ceab1515337eed25202413cfcc3415b6d214",
  "tasksDigest": "d21eb268c880fee1c7b25f84c3601df294ce56352fef8f5847c28174ad396243",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
