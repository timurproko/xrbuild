# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A controller active while its question shows and put down before the answer confirms the answer and the ticks.
- A ticked controller never active while its questions show reads WRONG and fails the run; an answer without a reading reads unconfirmed and leaves the run incomplete.
- A correct dot answer given while pointing with the other controller never reads WRONG.
- Reports from before still read.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "read-inputs-while-asked",
  "sourcePr": 871,
  "archive": "openspec/changes/archive/2027-01-01-read-inputs-while-asked/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-read-inputs-while-asked/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "220178167c286fdbde9601760e7e752e5a36e663",
  "acceptanceScenarios": [
    "A controller active while its question shows and put down before the answer confirms the answer and the ticks.",
    "A ticked controller never active while its questions show reads WRONG and fails the run; an answer without a reading reads unconfirmed and leaves the run incomplete.",
    "A correct dot answer given while pointing with the other controller never reads WRONG.",
    "Reports from before still read."
  ],
  "archiveDigest": "90edf5a3e426881bd8d00ae0b88e20b55dde3d462b7ce06c7873a3bcf83e96b1",
  "specDigest": "4cc5e7740476b0aea7cd0a76c051d432ab1a6359ded9c00929a15e73439b87f9",
  "tasksDigest": "e2dfc9387cb5410b6e7a9efb39b29ec7a1ebf85fb453c08521ad85adc894dd9c",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
