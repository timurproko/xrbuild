# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- On a 3D display whose mouse spans the panel, a click where both eyes show the Size control opens its list in both eyes and a chosen size applies.
- The cursor is drawn above the overlay toolbar at the mouse's place in each eye, and the scene cursor returns once the mouse leaves the toolbar.
- Ordinary displays, browser runs and side-by-side views whose mouse stays within one eye keep their overlay toolbars as before.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "overlay-toolbar-spanning-mouse",
  "sourcePr": 379,
  "archive": "openspec/changes/archive/2026-12-22-overlay-toolbar-spanning-mouse/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-overlay-toolbar-spanning-mouse/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "34a05f7de585260fc745726687d60b9f20712f8b",
  "acceptanceScenarios": [
    "On a 3D display whose mouse spans the panel, a click where both eyes show the Size control opens its list in both eyes and a chosen size applies.",
    "The cursor is drawn above the overlay toolbar at the mouse's place in each eye, and the scene cursor returns once the mouse leaves the toolbar.",
    "Ordinary displays, browser runs and side-by-side views whose mouse stays within one eye keep their overlay toolbars as before."
  ],
  "archiveDigest": "49790996761190a420a44de1eb724197ad0fb61fbd40ec9d038d56261bc8f449",
  "specDigest": "c3ff7b702d57b743f88a97fcc9ade77b9ffb1a76d0ad82027237782f3b8eb105",
  "tasksDigest": "496150b244cb683ccd75a96c164ac90d373f1e2a5da1916cab535f4b6a9d2d08",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
