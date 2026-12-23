# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Every comparison runs from one recording with nothing switched by hand, and the last lines of the log are the verdict line of each setting and the TensorRT line.
- A bench command the workspace lacks, or one that stops, is named in plain words and the other comparisons still run.
- A workspace with none of turn, fresh and sweep stops the check before it opens the cameras.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "add-tune-pc-check",
  "sourcePr": 429,
  "archive": "openspec/changes/archive/2026-12-23-add-tune-pc-check/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-add-tune-pc-check/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "6e66f23e2567979aa5c00fece79da0e6ecb85726",
  "acceptanceScenarios": [
    "Every comparison runs from one recording with nothing switched by hand, and the last lines of the log are the verdict line of each setting and the TensorRT line.",
    "A bench command the workspace lacks, or one that stops, is named in plain words and the other comparisons still run.",
    "A workspace with none of turn, fresh and sweep stops the check before it opens the cameras."
  ],
  "archiveDigest": "c8a67f6a8a306e616054424750cf545779bb0d777a99284c4837e202bc07330c",
  "specDigest": "c05de567814f04ee8e0ecfabddad63ee288def218123e730244c3cb7d7372f9d",
  "tasksDigest": "4808647bc7938fc138d5fda1a8cb1c9ff8d6238fa710d92786c43ce250fdef02",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
