# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Both test app states draw whole and without overlaps in windows of 1100 by 800, 1600 by 700 and 700 by 780.
- A desktop window resized after launch re-renders the page at its new size, so round controls stay round.
- Voice Assistant's settings tab in the App card reads Voice, with no line above its first section.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "fit-voice-test-app-to-its-window",
  "sourcePr": 761,
  "archive": "openspec/changes/archive/2026-12-31-fit-voice-test-app-to-its-window/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-fit-voice-test-app-to-its-window/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "28673e5b9eab0b959d111d6ae93b470745737f9c",
  "acceptanceScenarios": [
    "Both test app states draw whole and without overlaps in windows of 1100 by 800, 1600 by 700 and 700 by 780.",
    "A desktop window resized after launch re-renders the page at its new size, so round controls stay round.",
    "Voice Assistant's settings tab in the App card reads Voice, with no line above its first section."
  ],
  "archiveDigest": "fc0c87a9084ea491132dc8853e0739a32a609e342247c291cbb69a43063a345e",
  "specDigest": "7093322ccc227720916d09ee693fdcbf469d1adf912eb9ba34ba8056a780e062",
  "tasksDigest": "6ae69a8967b2ec92d0b64f6e196a8b084c2d4bd2b891ddc7264c41bb18c45b16",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
