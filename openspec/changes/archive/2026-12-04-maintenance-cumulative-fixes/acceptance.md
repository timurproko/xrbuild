# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Update checks collisions only for incoming paths, so millions of ignored build files are not listed; colliding local paths are still refused.
- On Hands, tabs switch even when state reads are slow, and the preset icon stays inside the panel with tabs shown as icons when needed.
- The status bar shows Update alone when available, else Rebuild alone, else Restart alone.
- After a failed Update the next lower needed action shows beside Update until a retry starts or an Update succeeds.
- The startup dialog shows no footer hint while it runs, and an app's Hands preset shows no explanatory sentence under it.
- A chosen platform stays selected when projects reload during its save; a failed save shows the saved platform.
- The status bar's top line is visible in the card outline colour, with the page fade ending above it.
- Embed can be changed while a platform choice saves; both the platform and the Embed value end up saved.
- Unselected segmented choices hover like a dropdown; the pressed choice looks the same as at rest.
- The host Rebuild links its prerequisite test program, and an app importing three builds in a dev panel snapshot.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "maintenance-cumulative-fixes",
  "sourcePr": 126,
  "archive": "openspec/changes/archive/2026-12-04-maintenance-cumulative-fixes/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-04-maintenance-cumulative-fixes/acceptance.md",
  "finalizedDate": "2026-12-04",
  "specBaseSha": "e7bf7c5e60c439268d30fc390de4c377ebf4f6dc",
  "acceptanceScenarios": [
    "Update checks collisions only for incoming paths, so millions of ignored build files are not listed; colliding local paths are still refused.",
    "On Hands, tabs switch even when state reads are slow, and the preset icon stays inside the panel with tabs shown as icons when needed.",
    "The status bar shows Update alone when available, else Rebuild alone, else Restart alone.",
    "After a failed Update the next lower needed action shows beside Update until a retry starts or an Update succeeds.",
    "The startup dialog shows no footer hint while it runs, and an app's Hands preset shows no explanatory sentence under it.",
    "A chosen platform stays selected when projects reload during its save; a failed save shows the saved platform.",
    "The status bar's top line is visible in the card outline colour, with the page fade ending above it.",
    "Embed can be changed while a platform choice saves; both the platform and the Embed value end up saved.",
    "Unselected segmented choices hover like a dropdown; the pressed choice looks the same as at rest.",
    "The host Rebuild links its prerequisite test program, and an app importing three builds in a dev panel snapshot."
  ],
  "archiveDigest": "23fcb65b706617db7f14b3bc7589c7a06f0fb7ac7e26672a5a14c032d3dbd242",
  "specDigest": "5d2af1ccd4735b98371ae9bc868964971e2e082b58f5028d75fb99956a5b11ac",
  "tasksDigest": "ba2ba792f0f561332c478c563bca8e39f03e23e5410d4820c03d7e1defa83c70",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
