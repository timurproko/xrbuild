# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A second Play press is refused at once with `launch-in-progress` and shows no dialog.
- Stop during admission, the queue, the Dev wait or the window wait ends the launch and Play works at once.
- Launch-sequence tests pass 49 of 49; Chrome cases pass on Browser and Desktop.
- Dev processes stay on the polling tracker with its known limit (see tasks.md section 2); replacing it with the standalone launcher is a separate change.
- Whether a window flashes after an early Stop, and the exact host exit time before the first window, are not proven.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "one-launch-sequence",
  "sourcePr": 905,
  "archive": "openspec/changes/archive/2027-01-01-one-launch-sequence/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-one-launch-sequence/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "de504b459a37df2605f7964345e6a1dac7f246c1",
  "acceptanceScenarios": [
    "A second Play press is refused at once with `launch-in-progress` and shows no dialog.",
    "Stop during admission, the queue, the Dev wait or the window wait ends the launch and Play works at once.",
    "Launch-sequence tests pass 49 of 49; Chrome cases pass on Browser and Desktop.",
    "Dev processes stay on the polling tracker with its known limit (see tasks.md section 2); replacing it with the standalone launcher is a separate change.",
    "Whether a window flashes after an early Stop, and the exact host exit time before the first window, are not proven."
  ],
  "archiveDigest": "2016f4797a3726213e928d0edd37b8ee25df2a5b295d5da25bf7baad521d54e8",
  "specDigest": "88aded1024ec93614bf4367e7d5fbce26117aa5933ee5f9a8a14a6931a37e401",
  "tasksDigest": "9525575d910a8f876efd7b61ab051ca5f3207310e48bf59643125eb3c9bb5a93",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
