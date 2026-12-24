# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Unticking History graph in the Machine row's gear removes Machine's graph on the board at once, and Save preset keeps the choice.
- Unticking Page rate limit and Hand drops for FPS leaves out those two rows and keeps the other readings.
- A preset saved before item choices shows every item, and Camera's row offers no gear.
- An app's Debug cards, overlay and package leave out the items its preset hides, and two presets shown together keep their own choices.
- While an app runs, the Widgets list shows the same groups and rows as when stopped, disabled and without grips.
- At about 1040 px the Debug page shows two cards side by side.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "choose-debug-widget-items",
  "sourcePr": 484,
  "archive": "openspec/changes/archive/2026-12-24-choose-debug-widget-items/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-24-choose-debug-widget-items/acceptance.md",
  "finalizedDate": "2026-12-24",
  "specBaseSha": "8d9efa80f117ff9db1bd47bc7dafbaaa9b40759e",
  "acceptanceScenarios": [
    "Unticking History graph in the Machine row's gear removes Machine's graph on the board at once, and Save preset keeps the choice.",
    "Unticking Page rate limit and Hand drops for FPS leaves out those two rows and keeps the other readings.",
    "A preset saved before item choices shows every item, and Camera's row offers no gear.",
    "An app's Debug cards, overlay and package leave out the items its preset hides, and two presets shown together keep their own choices.",
    "While an app runs, the Widgets list shows the same groups and rows as when stopped, disabled and without grips.",
    "At about 1040 px the Debug page shows two cards side by side."
  ],
  "archiveDigest": "e5c704e5762002e3644eb22b055e18f41a1c4e9d30b27d475c1f405604070877",
  "specDigest": "e3614d6daecb83f68f078b9503447d1bd0c1cbbd3d7c9654528efe18eb806d33",
  "tasksDigest": "7c1896b295c28e22e744f20786122f3864493f333bf65f37dee51fce0b20edaf",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
