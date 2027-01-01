# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- With Jobs, Logs or Recordings open, the main scrollbar starts and ends as far from the header and the drawer as it does from the header and status bar when closed
- UI Kit's App card shows the tabs App and AI, and another app that uses UI Kit shows UI Kit and AI
- Theme's Color has no label or column of its own: its swatch follows the Theme dropdown inside its field, named Choose color
- Under a drawer tall enough to unpin the Apps list, each of its section headings stays at the top of its section
- The render rate's tooltip reads Rendering in the Apps header, and its first line reads Rendering on Hands
- The capture menu shows the camera before Photo and the hand before Hands in each row's colour, with Photo's check at the right, at the same width as before
- Searching the Apps list for an archived project shows Archived as a grey pill on its row, selected or not, and the archived project's card tags it archived with the same grey pill
- A photo, stereo photo or hand recording opened full screen shows a header with the main header's background and no line, its name followed by Headset or Browser in the grey of Apps, and Copy, More options and Close at the main header's icon size

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "apps-page-look-fixes",
  "sourcePr": 896,
  "archive": "openspec/changes/archive/2027-01-01-apps-page-look-fixes/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-apps-page-look-fixes/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "cf468ebe3479a881d2cc5085dabea50e44e54823",
  "acceptanceScenarios": [
    "With Jobs, Logs or Recordings open, the main scrollbar starts and ends as far from the header and the drawer as it does from the header and status bar when closed",
    "UI Kit's App card shows the tabs App and AI, and another app that uses UI Kit shows UI Kit and AI",
    "Theme's Color has no label or column of its own: its swatch follows the Theme dropdown inside its field, named Choose color",
    "Under a drawer tall enough to unpin the Apps list, each of its section headings stays at the top of its section",
    "The render rate's tooltip reads Rendering in the Apps header, and its first line reads Rendering on Hands",
    "The capture menu shows the camera before Photo and the hand before Hands in each row's colour, with Photo's check at the right, at the same width as before",
    "Searching the Apps list for an archived project shows Archived as a grey pill on its row, selected or not, and the archived project's card tags it archived with the same grey pill",
    "A photo, stereo photo or hand recording opened full screen shows a header with the main header's background and no line, its name followed by Headset or Browser in the grey of Apps, and Copy, More options and Close at the main header's icon size"
  ],
  "archiveDigest": "8f6d7aacb67e96cb5f7ceb91c2d4f0669546cc3e2407ec06ad206dde613e0a59",
  "specDigest": "1a4878e5e59d58ffd4b3adb93215d52b80e8eab0b597e1d63b1332195d1d6ba0",
  "tasksDigest": "2d0acf22c0d854ad106c9867ad8673f1e650abfc09e49c7a436c14ae2d66932b",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
