# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Native ABI 1.0 plugins still load and run; ABI 1.1 appends size-guarded publishing and watch callbacks.
- Plugin topics are scoped, size-limited and rate-limited, with selected declarations preserved in launch and portable configuration.
- The Debug library lists plugin cards before launch and explains disabled, unselected and silent sources without blocking other plugin features.
- Apps publish validated app-namespace topics through the public SDK, grouped under the running app name.
- The synthetic hand provider feeds generic metrics cards without hardware and stops sending when its last watcher leaves.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "debug-plugin-topics",
  "sourcePr": 87,
  "archive": "openspec/changes/archive/2026-11-29-debug-plugin-topics/",
  "acceptanceManifest": "openspec/changes/archive/2026-11-29-debug-plugin-topics/acceptance.md",
  "finalizedDate": "2026-11-29",
  "specBaseSha": "bd7d81da8122b9e77c17978d937e97571b8c196a",
  "acceptanceScenarios": [
    "Native ABI 1.0 plugins still load and run; ABI 1.1 appends size-guarded publishing and watch callbacks.",
    "Plugin topics are scoped, size-limited and rate-limited, with selected declarations preserved in launch and portable configuration.",
    "The Debug library lists plugin cards before launch and explains disabled, unselected and silent sources without blocking other plugin features.",
    "Apps publish validated app-namespace topics through the public SDK, grouped under the running app name.",
    "The synthetic hand provider feeds generic metrics cards without hardware and stops sending when its last watcher leaves."
  ],
  "archiveDigest": "72b48bf5dcdd6f70ebc3d1bc7d6108152973ccc321228f5e614874cb9e4599b3",
  "specDigest": "52599cce85020c5f2e0ee346fda30c0af406134106ac2b3134df2c72ba069cb7",
  "tasksDigest": "7d32f1f0f5d737f9e92a04b75b4c5f99ec3a64c40cab4fb9e4c85cd5e9b49dae",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
