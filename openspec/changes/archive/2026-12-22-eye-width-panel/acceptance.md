# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Render offers an Eye width setting with Full as the default and Panel as the opt-in choice.
- Panel draws each eye at the width the display shows and keeps pointer and overlay sizes unchanged.
- A display that does not squeeze shows Eye width as the one value Full.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "eye-width-panel",
  "sourcePr": 406,
  "archive": "openspec/changes/archive/2026-12-22-eye-width-panel/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-eye-width-panel/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "ae7357405a5bcd1c818d9ca7987f749136b85707",
  "acceptanceScenarios": [
    "Render offers an Eye width setting with Full as the default and Panel as the opt-in choice.",
    "Panel draws each eye at the width the display shows and keeps pointer and overlay sizes unchanged.",
    "A display that does not squeeze shows Eye width as the one value Full."
  ],
  "archiveDigest": "b39f9e0459948648ee67b5ed143bdd3a45985b8cbe3cbf3dda02e2ba268366cd",
  "specDigest": "90504b86caa31ed3ee5bcf374dbd7d963424aeefecfa8b7dffa7ee0ff89d3f8b",
  "tasksDigest": "6e1a5ed9dfe4cf513cee41d3300f6839891ff6e8814cbb52933fbdeaf6b7641b",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
