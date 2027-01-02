# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A reading from before or after a question does not confirm or contradict its answer.
- Contradictions fail the affected step and run; a missing reading leaves the answer and run incomplete unless another finding fails it.
- Both tests keep the existing launches and question count, with no measuring hold after an answer.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "judge-live-pointer-and-input",
  "sourcePr": 928,
  "archive": "openspec/changes/archive/2027-01-02-judge-live-pointer-and-input/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-judge-live-pointer-and-input/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "8e1693a2695707980c083bd8cd940ef826772b81",
  "acceptanceScenarios": [
    "A reading from before or after a question does not confirm or contradict its answer.",
    "Contradictions fail the affected step and run; a missing reading leaves the answer and run incomplete unless another finding fails it.",
    "Both tests keep the existing launches and question count, with no measuring hold after an answer."
  ],
  "archiveDigest": "6cb4b81ee034395b01d41e8ad12e2b2b73f28046bce634a9e394dc16e803c0d2",
  "specDigest": "df739f4e44c000e34e1b311e280acd03fe7999e194091cf55be85c4d0de44527",
  "tasksDigest": "996f427c297ec9046636a63e7934608d43fd30aba377c20d712c1e7a942e084e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
