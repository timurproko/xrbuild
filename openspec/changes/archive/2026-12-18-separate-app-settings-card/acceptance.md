# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- App stays visible below compact and expanded Settings on Run, Publish and Build, including when there are no app settings.
- Settings tabs contain only applicable platform sections. Keyboard navigation, drag order and restored selection exclude App and its former divider.
- App fields, library controls and controller mappings retain their save and lock rules. Stopping a run restores the saved Theme in the App card.
- Changing headset input shows or hides Controllers immediately without leaving General, and a failed save restores both controls.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "separate-app-settings-card",
  "sourcePr": 245,
  "archive": "openspec/changes/archive/2026-12-18-separate-app-settings-card/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-18-separate-app-settings-card/acceptance.md",
  "finalizedDate": "2026-12-18",
  "specBaseSha": "d3608b4666b3f103d85e7270e0a03f8a13ff6dd9",
  "acceptanceScenarios": [
    "App stays visible below compact and expanded Settings on Run, Publish and Build, including when there are no app settings.",
    "Settings tabs contain only applicable platform sections. Keyboard navigation, drag order and restored selection exclude App and its former divider.",
    "App fields, library controls and controller mappings retain their save and lock rules. Stopping a run restores the saved Theme in the App card.",
    "Changing headset input shows or hides Controllers immediately without leaving General, and a failed save restores both controls."
  ],
  "archiveDigest": "6687dae653bc499b5a32d4f653f47ff7d0fa8df982837589f29c6440ae7e6a6e",
  "specDigest": "32d591904d08c7ea394a03bac1116e0db0af42215af4042d72d726ccf726e4e8",
  "tasksDigest": "41c2c5990ee6e1aa9ef2bd9e6a507ff403259b07108943eb1bc9562e3d7470ae",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
