# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- An app declaring Voice Assistant that runs on Browser from its dev server can ask for the microphone, and the browser asks the person.
- An app without the declaration that runs on Browser is refused the microphone without a question, even after a person allowed a voice app.
- The developer view goes from loading to ready or failed on its own, naming the reason when it fails.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "voice-microphone-in-browser",
  "sourcePr": 872,
  "archive": "openspec/changes/archive/2027-01-01-voice-microphone-in-browser/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-voice-microphone-in-browser/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "220178167c286fdbde9601760e7e752e5a36e663",
  "acceptanceScenarios": [
    "An app declaring Voice Assistant that runs on Browser from its dev server can ask for the microphone, and the browser asks the person.",
    "An app without the declaration that runs on Browser is refused the microphone without a question, even after a person allowed a voice app.",
    "The developer view goes from loading to ready or failed on its own, naming the reason when it fails."
  ],
  "archiveDigest": "09fb6db91d4ea5e4ac7a18d3aa6124366f19cbd2953b6fbe7c83456832d4e3b4",
  "specDigest": "632dd357d44e44ccf595d24e1c9deaffa28cedafede80f818b33e3ea6cbf765e",
  "tasksDigest": "ec362f77bf188fefbd67a2647b5b0eaccb29b79ef7e3b6f9055015cd5f3f48dd",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
