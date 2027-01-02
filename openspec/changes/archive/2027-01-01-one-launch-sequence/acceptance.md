# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A second Play press while another Play holds the launch is refused at once with `launch-in-progress` and shows no dialog; a repeat of a still-queued launch attaches to it instead.
- Stop during admission, the queue, the Dev wait or the window wait ends the launch; Play is offered again once the launch's own work and the run's shutdown ended, at once after a refusal that acquired nothing.
- Launch-sequence, host and Chrome cases cover these behaviors; four groups of extra checks are deferred to a follow-up and are not claimed.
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
  "specBaseSha": "53b068c6aece054c9393784616fe745ad687eaca",
  "acceptanceScenarios": [
    "A second Play press while another Play holds the launch is refused at once with `launch-in-progress` and shows no dialog; a repeat of a still-queued launch attaches to it instead.",
    "Stop during admission, the queue, the Dev wait or the window wait ends the launch; Play is offered again once the launch's own work and the run's shutdown ended, at once after a refusal that acquired nothing.",
    "Launch-sequence, host and Chrome cases cover these behaviors; four groups of extra checks are deferred to a follow-up and are not claimed.",
    "Dev processes stay on the polling tracker with its known limit (see tasks.md section 2); replacing it with the standalone launcher is a separate change.",
    "Whether a window flashes after an early Stop, and the exact host exit time before the first window, are not proven."
  ],
  "archiveDigest": "0beaad775c22ade2a2cd7998badfb59034bcd36158a001635f50cd6e5cd4d70e",
  "specDigest": "f3ffd25335b38860181e1e0c3a5cef572110a8c4107d645c8d25b68a060631d9",
  "tasksDigest": "fb0f0f553fefd9668ad93ea31393bb445daa11b26d5fc0b982aec9a4372e042b",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
