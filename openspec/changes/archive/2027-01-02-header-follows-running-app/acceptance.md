# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- With one app running and another selected, the header shows an enabled Stop named after the running app, an enabled Pause and its status.
- Stop pressed with another app selected stops the running app and leaves the selection where it is.
- While the running app launches, its Stop stays disabled until it runs.
- With nothing running, the header shows the selected app's Start with its own blocker as before.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "header-follows-running-app",
  "sourcePr": 966,
  "archive": "openspec/changes/archive/2027-01-02-header-follows-running-app/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-header-follows-running-app/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "a7a72e4a7f3b66eedbef9ca66e0ed3e938d41879",
  "acceptanceScenarios": [
    "With one app running and another selected, the header shows an enabled Stop named after the running app, an enabled Pause and its status.",
    "Stop pressed with another app selected stops the running app and leaves the selection where it is.",
    "While the running app launches, its Stop stays disabled until it runs.",
    "With nothing running, the header shows the selected app's Start with its own blocker as before."
  ],
  "archiveDigest": "293d149d54db88a2eb946f74769d0702ac2927cc4ae62922ba11ef9f7692aef8",
  "specDigest": "65bc9175bd7bdd5c5ea3bafc15aa93f1ebaa812505410ce8f64138df82817865",
  "tasksDigest": "e61b9609806a9f6e8510f5c9f8f2e4d706c810aa5ede25b4d149bf23b2a0c294",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
