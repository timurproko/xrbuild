# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Hovering or clicking beside a switch, on its On, Off or mode word or on its setting's name neither lights nor switches it.
- Hovering the track lights it with the pointer cursor and a click on the track switches it, in Runtime, the App card and a library's settings.
- Each switch keeps its accessible name, Space toggles it, a disabled switch stays unlit and its tooltip shows on the switch alone.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "switch-track-hit-area",
  "sourcePr": 766,
  "archive": "openspec/changes/archive/2026-12-31-switch-track-hit-area/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-switch-track-hit-area/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "a7c66f0a41932fe505c9863015364ca40f8e7a99",
  "acceptanceScenarios": [
    "Hovering or clicking beside a switch, on its On, Off or mode word or on its setting's name neither lights nor switches it.",
    "Hovering the track lights it with the pointer cursor and a click on the track switches it, in Runtime, the App card and a library's settings.",
    "Each switch keeps its accessible name, Space toggles it, a disabled switch stays unlit and its tooltip shows on the switch alone."
  ],
  "archiveDigest": "324761d2eb34e7b515ea3c66269c6670ddf7d8921d48040be0cb38b27777ab6d",
  "specDigest": "3ea01e8051864b3ed7bfd4aa28d4dd78ac9599ea6ef231c5d068d69f3b711608",
  "tasksDigest": "a5e3df89007033f7ccba3e708cae5b723da9a2c1d72cdbe85bcb932a4802a916",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
