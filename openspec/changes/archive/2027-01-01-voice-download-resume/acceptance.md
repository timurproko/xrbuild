# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A reset at the start or in the middle of a model file is retried, and the retry asks only for the bytes still missing.
- A host that answers a resumed request with the wrong byte range gets the whole file again instead of a spliced one.
- A damaged or outdated partial file starts again, and every file is still checked against its pinned size and SHA-256.
- Cancel stops the download at once, also during the wait before a retry, and keeps no partial bytes.
- When the retries end, the Models row shows one short reason beside Download until the next press, also after a reload.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "voice-download-resume",
  "sourcePr": 923,
  "archive": "openspec/changes/archive/2027-01-01-voice-download-resume/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-voice-download-resume/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "e415dbc82da5dc725f301d7a46163461a2f2d35f",
  "acceptanceScenarios": [
    "A reset at the start or in the middle of a model file is retried, and the retry asks only for the bytes still missing.",
    "A host that answers a resumed request with the wrong byte range gets the whole file again instead of a spliced one.",
    "A damaged or outdated partial file starts again, and every file is still checked against its pinned size and SHA-256.",
    "Cancel stops the download at once, also during the wait before a retry, and keeps no partial bytes.",
    "When the retries end, the Models row shows one short reason beside Download until the next press, also after a reload."
  ],
  "archiveDigest": "4a80b187268c8dbab6b7e75b419c2d84b499f03045d4361e7179fc4dbb5a2796",
  "specDigest": "470820f995d319e63d0b76cea3edda193eebea0c5d3c8088320a23dac899c177",
  "tasksDigest": "a57b9b30b5e9468be67c94628bbe2856b448254ca4e1756b6489030e3cbf49a7",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
