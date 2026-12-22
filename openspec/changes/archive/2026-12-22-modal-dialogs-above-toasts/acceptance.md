# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A toast raised while a modal dialog is open is drawn under the dialog and its scrim.
- A modal dialog opened while a toast is showing is drawn in front of the toast.
- After the last modal dialog closes, the toast is drawn in front again and its action works.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "modal-dialogs-above-toasts",
  "sourcePr": 390,
  "archive": "openspec/changes/archive/2026-12-22-modal-dialogs-above-toasts/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-modal-dialogs-above-toasts/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "f94f6f0a3df014c1c766e9ce6beca0e2c56ebc6e",
  "acceptanceScenarios": [
    "A toast raised while a modal dialog is open is drawn under the dialog and its scrim.",
    "A modal dialog opened while a toast is showing is drawn in front of the toast.",
    "After the last modal dialog closes, the toast is drawn in front again and its action works."
  ],
  "archiveDigest": "0882eb048e76c59f4df5f1f24032b4e9641763e6a7bb29c957ae1c482ecc5d11",
  "specDigest": "54100f9479cc60ee088fcd53dea973210bef99264bf475652b8ca1b23ab6bde6",
  "tasksDigest": "99cee072f836a8f9391ce63fcd460684e97eb04eaa4740f381004bc6715b626b",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
