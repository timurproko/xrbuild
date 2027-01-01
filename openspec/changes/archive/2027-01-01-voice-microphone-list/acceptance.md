# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The Microphone list offers System default and every connected microphone, with no Show microphone names item.
- The browser asks only when the person opens the dropdown, by pointer or keyboard, never when the page loads.
- After Allow the open list fills with the names, and later openings show them without asking.
- A closed question is asked again at the next opening; a refused one is not, and a line says how to allow it.
- Each microphone shows the name in its first brackets, and names that would read the same show whole.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "voice-microphone-list",
  "sourcePr": 882,
  "archive": "openspec/changes/archive/2027-01-01-voice-microphone-list/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-voice-microphone-list/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "81a455195afcc9310c3eb47dcf9c04eccc04e399",
  "acceptanceScenarios": [
    "The Microphone list offers System default and every connected microphone, with no Show microphone names item.",
    "The browser asks only when the person opens the dropdown, by pointer or keyboard, never when the page loads.",
    "After Allow the open list fills with the names, and later openings show them without asking.",
    "A closed question is asked again at the next opening; a refused one is not, and a line says how to allow it.",
    "Each microphone shows the name in its first brackets, and names that would read the same show whole."
  ],
  "archiveDigest": "dcb455399b29c5a0a3659555ede163d8868819d1f4da66422af04b4463e5b16a",
  "specDigest": "7c2bd608d0ebf623ccc3f0de01feb4a86fca71f7a199ff5a9761c14ba97816b9",
  "tasksDigest": "9d192e4205a38946506ff3f56d62df7c4aae6ac7d4e3d7b9bc1b180a10f71f3e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
