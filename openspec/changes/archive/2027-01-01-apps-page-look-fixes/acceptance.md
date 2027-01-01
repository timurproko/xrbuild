# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- With Jobs, Logs or Recordings open, the main scrollbar starts and ends as far from the header and the drawer as it does from the header and status bar when closed
- UI Kit's App card shows the tabs App and AI, and another app that uses UI Kit shows UI Kit and AI
- Theme's Color has no label or column of its own: its swatch follows the Theme dropdown inside its field, named Choose color
- Under a drawer tall enough to unpin the Apps list, each of its section headings stays at the top of its section
- The render rate's tooltip reads Rendering in the Apps header, and its first line reads Rendering on Hands
- The capture menu shows the camera before Photo and the hand before Hands in each row's colour, with Photo's check at the right, at the same width as before

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "apps-page-look-fixes",
  "sourcePr": 896,
  "archive": "openspec/changes/archive/2027-01-01-apps-page-look-fixes/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-apps-page-look-fixes/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "afe9bbad6c36be813d1847c99bc567650254bc8b",
  "acceptanceScenarios": [
    "With Jobs, Logs or Recordings open, the main scrollbar starts and ends as far from the header and the drawer as it does from the header and status bar when closed",
    "UI Kit's App card shows the tabs App and AI, and another app that uses UI Kit shows UI Kit and AI",
    "Theme's Color has no label or column of its own: its swatch follows the Theme dropdown inside its field, named Choose color",
    "Under a drawer tall enough to unpin the Apps list, each of its section headings stays at the top of its section",
    "The render rate's tooltip reads Rendering in the Apps header, and its first line reads Rendering on Hands",
    "The capture menu shows the camera before Photo and the hand before Hands in each row's colour, with Photo's check at the right, at the same width as before"
  ],
  "archiveDigest": "cd6a64a7e439bb2bba3c801aa91462202b5c9f96ff5eddf771d2603f810aeb48",
  "specDigest": "b477c68ba219502886c097a7f39b4185a605ddb43a0b70eee504114cc8daf56e",
  "tasksDigest": "0b1413fc5e81acafd4e045ac2ff0a8fc9be0ca64cdbeff4fb4e3934e4e7a72b1",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
