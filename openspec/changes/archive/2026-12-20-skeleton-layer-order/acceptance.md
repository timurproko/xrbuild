# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Dragging Constraints above Smoothing saves Constraints first in the preset, and hand tracking then runs Constraints before Smoothing.
- A preset saved before this change keeps running Smoothing before Constraints.
- A folded layer card stays folded after a reload and in an app's Hands dialog.
- The Layers tab shows Skeleton and Hand mesh headings, names the mesh card SOMA, and shows its status chip before Install.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "skeleton-layer-order",
  "sourcePr": 301,
  "archive": "openspec/changes/archive/2026-12-20-skeleton-layer-order/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-20-skeleton-layer-order/acceptance.md",
  "finalizedDate": "2026-12-20",
  "specBaseSha": "b4648fe4a5f372d101b2151eb9931ab2be448f43",
  "acceptanceScenarios": [
    "Dragging Constraints above Smoothing saves Constraints first in the preset, and hand tracking then runs Constraints before Smoothing.",
    "A preset saved before this change keeps running Smoothing before Constraints.",
    "A folded layer card stays folded after a reload and in an app's Hands dialog.",
    "The Layers tab shows Skeleton and Hand mesh headings, names the mesh card SOMA, and shows its status chip before Install."
  ],
  "archiveDigest": "0609b2ee21dd8dae8122b533dc8ecea74b02a90914fdd9d4d029a6bbe51e533d",
  "specDigest": "33bb9791c9000580d296bf9ae28f00aa7c43b762bf0085ccf1ce0c82a2d80f4e",
  "tasksDigest": "90b04eccaccd7b4d8327987be91d0615c758233b335c8db314a17e908e70608d",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
