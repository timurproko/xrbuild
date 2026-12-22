# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A toast raised while a modal dialog is open is drawn under the dialog and its scrim.
- A modal dialog opened while a toast is showing is drawn in front of the toast.
- After the last modal dialog closes, the toast is drawn in front again and its action works.
- After a plugin setting save that needs a rebuild, the Rebuild needed toast never shows while the status bar has no Rebuild.
- Once the status bar shows Rebuild for a locked Publish or Build, the Rebuild needed toast appears without waiting for a redraw.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "modal-dialogs-above-toasts",
  "sourcePr": 390,
  "archive": "openspec/changes/archive/2026-12-22-modal-dialogs-above-toasts/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-modal-dialogs-above-toasts/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "d502d7a4900feb9502d2239da30fca13068fded1",
  "acceptanceScenarios": [
    "A toast raised while a modal dialog is open is drawn under the dialog and its scrim.",
    "A modal dialog opened while a toast is showing is drawn in front of the toast.",
    "After the last modal dialog closes, the toast is drawn in front again and its action works.",
    "After a plugin setting save that needs a rebuild, the Rebuild needed toast never shows while the status bar has no Rebuild.",
    "Once the status bar shows Rebuild for a locked Publish or Build, the Rebuild needed toast appears without waiting for a redraw."
  ],
  "archiveDigest": "bfb7dab7a430a540ebe86cbb5b093889b9de644d805650eba097e597417976ad",
  "specDigest": "3b871dfeb1c5e298bd92cd4bc6264f2c59ad93354fa7b87b544f46d702e78d2c",
  "tasksDigest": "935989a946a5ac197bdbe48c43d423f0d5fb511499bf378b697b0264ca848a3c",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
