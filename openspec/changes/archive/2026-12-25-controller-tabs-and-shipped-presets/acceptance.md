# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Display → Controllers shows one controller's drawing and binding menus at a time under Left and Right tabs.
- The chosen hand stays chosen in compact Settings and after a reload.
- The Headset Run presets menu lists Default, Left-handed mirror and Trigger only first, also without a controller schema store.
- A built-in Headset Run preset can be chosen or duplicated, but not renamed, deleted, dragged, overwritten or named again.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "controller-tabs-and-shipped-presets",
  "sourcePr": 530,
  "archive": "openspec/changes/archive/2026-12-25-controller-tabs-and-shipped-presets/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-controller-tabs-and-shipped-presets/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "73e086e94bc6edd694979df0773a16844404add8",
  "acceptanceScenarios": [
    "Display → Controllers shows one controller's drawing and binding menus at a time under Left and Right tabs.",
    "The chosen hand stays chosen in compact Settings and after a reload.",
    "The Headset Run presets menu lists Default, Left-handed mirror and Trigger only first, also without a controller schema store.",
    "A built-in Headset Run preset can be chosen or duplicated, but not renamed, deleted, dragged, overwritten or named again."
  ],
  "archiveDigest": "efd0e040e6e2c6e4af7d9b81a09935534c86838202d9d91180447e15d636ceb5",
  "specDigest": "96e746e6e0670aa7e9ea66709592d3d2218715559eb586e4b6f6b61667750347",
  "tasksDigest": "d6f988399ace7e7bbf5f764e8cd258990c119ba6c64d017b8ecda17c8ae2a799",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
