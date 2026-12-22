# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Double-clicking pc-checks.cmd shows the four checks, and a check also runs by its name or menu number with its options.
- A check runs the app XR Build is running or ran last unless --app names another, and changes no saved settings.
- Each run writes a pc-check log named by check and time beside the script, even when it stops, and Git ignores it.
- The record check prompts a still hand, then slow and fast moves, and reports the recording folder's size.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "add-pc-checks-script",
  "sourcePr": 413,
  "archive": "openspec/changes/archive/2026-12-22-add-pc-checks-script/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-add-pc-checks-script/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "9bdf2eb623c72c999265dfa08da3da7f2b796160",
  "acceptanceScenarios": [
    "Double-clicking pc-checks.cmd shows the four checks, and a check also runs by its name or menu number with its options.",
    "A check runs the app XR Build is running or ran last unless --app names another, and changes no saved settings.",
    "Each run writes a pc-check log named by check and time beside the script, even when it stops, and Git ignores it.",
    "The record check prompts a still hand, then slow and fast moves, and reports the recording folder's size."
  ],
  "archiveDigest": "265ae41ccc40ce70283d2943d025f15108d2f1f22e1401d399423461b50e333c",
  "specDigest": "ab7ff5ffb18604143fb0e0f2215f4e32c547e18f29b30d6c26815f7da0e3f2d4",
  "tasksDigest": "735b3eba5fcac6e973e4f2f13d3db0c46580b84e6b4b442826eb78e2962be9b1",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
