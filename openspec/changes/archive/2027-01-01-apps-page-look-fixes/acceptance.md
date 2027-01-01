# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- With Jobs, Logs or Recordings open, the main scrollbar starts and ends as far from the header and the drawer as it does from the header and status bar when closed
- UI Kit's App card shows the tabs App and AI, and another app that uses UI Kit shows UI Kit and AI
- Theme's Color has no label or column of its own: its swatch follows the Theme dropdown inside its field, named Choose color
- Under a drawer tall enough to unpin the Apps list, each of its section headings stays at the top of its section
- The render rate's tooltip reads Rendering in the Apps header, and its first line reads Rendering on Hands

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "apps-page-look-fixes",
  "sourcePr": 896,
  "archive": "openspec/changes/archive/2027-01-01-apps-page-look-fixes/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-apps-page-look-fixes/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "3dfd6146ff95ba545c366b7fdcb7514daec45a06",
  "acceptanceScenarios": [
    "With Jobs, Logs or Recordings open, the main scrollbar starts and ends as far from the header and the drawer as it does from the header and status bar when closed",
    "UI Kit's App card shows the tabs App and AI, and another app that uses UI Kit shows UI Kit and AI",
    "Theme's Color has no label or column of its own: its swatch follows the Theme dropdown inside its field, named Choose color",
    "Under a drawer tall enough to unpin the Apps list, each of its section headings stays at the top of its section",
    "The render rate's tooltip reads Rendering in the Apps header, and its first line reads Rendering on Hands"
  ],
  "archiveDigest": "04334839e275eca2dd8cb524273f5e6adcfc0e84dd35c3a87568c31f9547091f",
  "specDigest": "85d57025bc81b67c215ecace8531cb0f6045fbb4f39c378f8faaa5c7928fffb4",
  "tasksDigest": "2ebbefee880b2565c7b057bbbab785e9601157137aeba8ee7efc9893217f8804",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
