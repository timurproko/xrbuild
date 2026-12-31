# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A photo tile leaves within a frame of a confirmed Delete and stays away while its files are removed
- An older Untitled take in the workspace recordings folder deletes on the first confirmation
- A refused Delete returns the tile to its place with a notice naming the recording and the reason
- Show in folder on a Hands take opens its folder with the take's file selected
- After Delete in the viewer it shows the next or previous recording, or closes when none is left

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "fix-recording-delete",
  "sourcePr": 763,
  "archive": "openspec/changes/archive/2026-12-31-fix-recording-delete/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-fix-recording-delete/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "28673e5b9eab0b959d111d6ae93b470745737f9c",
  "acceptanceScenarios": [
    "A photo tile leaves within a frame of a confirmed Delete and stays away while its files are removed",
    "An older Untitled take in the workspace recordings folder deletes on the first confirmation",
    "A refused Delete returns the tile to its place with a notice naming the recording and the reason",
    "Show in folder on a Hands take opens its folder with the take's file selected",
    "After Delete in the viewer it shows the next or previous recording, or closes when none is left"
  ],
  "archiveDigest": "a9732b1d41b4cc57148e1fcbec2f094292b5b83ec1d5a3076e562a22fdcd19c0",
  "specDigest": "2e1a717f9f3ca3dd57663e89f84ba994e96d00ee6456d453b97301097d95516b",
  "tasksDigest": "aeb9bac19ad85479736f2a35a2191f00f1e31d987587afd1bffb3d4a6b9e1a20",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
