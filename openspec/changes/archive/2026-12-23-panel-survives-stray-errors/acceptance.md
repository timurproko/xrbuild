# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A packager build that throws from a timer and leaves a rejected promise unhandled ends as Package built, and the open page never shows Session closed.
- The panel log holds both errors with stacks that point into the packager.
- A worker that prints to its error output and exits with code 3 leaves that line and the exit code in the panel log.
- CI required passes on the pushed head.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "panel-survives-stray-errors",
  "sourcePr": 445,
  "archive": "openspec/changes/archive/2026-12-23-panel-survives-stray-errors/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-panel-survives-stray-errors/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "511e503566c980ae692c15653ecef73c5fcccfe3",
  "acceptanceScenarios": [
    "A packager build that throws from a timer and leaves a rejected promise unhandled ends as Package built, and the open page never shows Session closed.",
    "The panel log holds both errors with stacks that point into the packager.",
    "A worker that prints to its error output and exits with code 3 leaves that line and the exit code in the panel log.",
    "CI required passes on the pushed head."
  ],
  "archiveDigest": "4e114294612572d974de43fad3695ea6a3884c6ed8ef638780e2893faf140b08",
  "specDigest": "332c1b0a56f19bf23005487bc0941f1148d9acd54d10994d273dfefa4421841e",
  "tasksDigest": "a61c3f262cb6ab2cb929b8746c718bc0f0df39027666220b26f92483fa3f2c09",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
