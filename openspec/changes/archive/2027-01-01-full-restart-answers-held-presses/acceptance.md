# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A press held when a full restart closes the front gets a 503 not-started answer and never runs on any panel.
- The page shows XR Build restarted and This action was not started in a warning notice instead of staying silent.
- Rebuild whose Restart request was held follows the restart and resumes without sending Restart again.
- Reads and event streams open when the front closes end as before and read again from the panel that comes back.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "full-restart-answers-held-presses",
  "sourcePr": 911,
  "archive": "openspec/changes/archive/2027-01-01-full-restart-answers-held-presses/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-full-restart-answers-held-presses/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "1085540effc09317fdefd3110dc4aae5278ea64e",
  "acceptanceScenarios": [
    "A press held when a full restart closes the front gets a 503 not-started answer and never runs on any panel.",
    "The page shows XR Build restarted and This action was not started in a warning notice instead of staying silent.",
    "Rebuild whose Restart request was held follows the restart and resumes without sending Restart again.",
    "Reads and event streams open when the front closes end as before and read again from the panel that comes back."
  ],
  "archiveDigest": "9c6b4cbcd7fff63f41785d444fbafec5362a2b25650f00c885f5450b491e2ef3",
  "specDigest": "21ed740200121ec54385c94a5e363a365933bfc3512eab797f59f9139cd72e50",
  "tasksDigest": "7df6d806218045e898e6bb66062acc56be442e61d7f6841e75c788fa6d979456",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
