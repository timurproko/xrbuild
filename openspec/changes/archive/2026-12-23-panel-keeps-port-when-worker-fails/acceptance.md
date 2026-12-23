# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A packager build that throws from a timer and leaves a rejected promise unhandled ends as Package built, and the open page never shows Session closed.
- The panel log holds both errors with stacks that point into the packager.
- A worker that prints to its error output and exits with code 3 leaves that line and the exit code in the panel log, and a fresh worker answers every status read on the same port.
- A restart whose old worker cannot close a plugin service keeps answering every status read, and only a fresh worker opens that service again.
- Quit ends the panel while a plugin service fails to close.
- CI required passes on the pushed head.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "panel-keeps-port-when-worker-fails",
  "sourcePr": 445,
  "archive": "openspec/changes/archive/2026-12-23-panel-keeps-port-when-worker-fails/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-panel-keeps-port-when-worker-fails/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "53dd4f82979b24adb71325dd58f65e35e23cf69a",
  "acceptanceScenarios": [
    "A packager build that throws from a timer and leaves a rejected promise unhandled ends as Package built, and the open page never shows Session closed.",
    "The panel log holds both errors with stacks that point into the packager.",
    "A worker that prints to its error output and exits with code 3 leaves that line and the exit code in the panel log, and a fresh worker answers every status read on the same port.",
    "A restart whose old worker cannot close a plugin service keeps answering every status read, and only a fresh worker opens that service again.",
    "Quit ends the panel while a plugin service fails to close.",
    "CI required passes on the pushed head."
  ],
  "archiveDigest": "a9f4b041fa285063506de9ce738f39de40f7e78235c1828fd3773a3893adbb74",
  "specDigest": "28e0054ef30f0afd32c2b42b9babdc8f439c4bf78c71653aaeb6d14f5f3dafc1",
  "tasksDigest": "ecaf043911f420be22ef60cc7388a01c9930358cb65d6225f814dd14182c4154",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
