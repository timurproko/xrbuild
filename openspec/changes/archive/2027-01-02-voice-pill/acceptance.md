# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The pill shows listening, paused, push to talk idle, hearing, working and blocked on the microphone ring.
- The caption follows Captions: Live shows words as heard, Final the finished sentence, Off none.
- A result shows green, a sentence not understood amber, and an undo reads Undone.
- Ask shows the question with a button per choice and Cancel, and pressing a choice runs it.
- Show asks Do this? with Yes and No, and Nothing shows no question.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "voice-pill",
  "sourcePr": 930,
  "archive": "openspec/changes/archive/2027-01-02-voice-pill/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-voice-pill/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "8182c4d5f4a858f965b496e9b82d709fff96bc7d",
  "acceptanceScenarios": [
    "The pill shows listening, paused, push to talk idle, hearing, working and blocked on the microphone ring.",
    "The caption follows Captions: Live shows words as heard, Final the finished sentence, Off none.",
    "A result shows green, a sentence not understood amber, and an undo reads Undone.",
    "Ask shows the question with a button per choice and Cancel, and pressing a choice runs it.",
    "Show asks Do this? with Yes and No, and Nothing shows no question."
  ],
  "archiveDigest": "14049ee8b6e17465a1d912f565a5e805ac8a82282504c2b19d9e2c15ec28cafb",
  "specDigest": "046978fab8a9158a35aae9f4dbfe327b573d34de127fea6ab621322ade645d98",
  "tasksDigest": "be53cdc34a0ff4f018d578cdf4c841aff9c7184a0a4ccde03f072635b905e14e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
