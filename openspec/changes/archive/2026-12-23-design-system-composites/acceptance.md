# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The Rebuild and job progress dialogs show Cancel, Retry, Restart and Close in one order and share one Autoclose setting.
- Every panel dialog draws its corner close button through one dialog shell, and a boolean setting draws as an On/Off switch.
- The design gallery shows each composite state as the panel draws it.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "design-system-composites",
  "sourcePr": 440,
  "archive": "openspec/changes/archive/2026-12-23-design-system-composites/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-design-system-composites/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "53dd4f82979b24adb71325dd58f65e35e23cf69a",
  "acceptanceScenarios": [
    "The Rebuild and job progress dialogs show Cancel, Retry, Restart and Close in one order and share one Autoclose setting.",
    "Every panel dialog draws its corner close button through one dialog shell, and a boolean setting draws as an On/Off switch.",
    "The design gallery shows each composite state as the panel draws it."
  ],
  "archiveDigest": "9e10d7210a7bcbe79639f059737494876179836e12784298ec276e53e5f74306",
  "specDigest": "268013c4c6aefb3dafa227fd7ab59915b9fdcbc53b30f6d3f5a6071e0a859c18",
  "tasksDigest": "84c564808ac050547181a7eafada52b931ec8f6e22a8b95eea0fc23c0f532b0c",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
