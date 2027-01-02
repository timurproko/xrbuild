# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A press on the empty panel, beside the panel or on a preview leaves the focused field and keeps its text.
- A press on another control leaves the field and does that control's action; a press on another field moves to it.
- A press on the field, its clear button, the headset keyboard or the voice pill keeps the field.
- A fingertip pushed through the glass where no control is leaves the field; one in front of the glass does nothing.
- On the Gift Workshop's Card step a press outside From clears the voice focus, so the pill listens for commands again.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "leave-text-field-on-press-outside",
  "sourcePr": 973,
  "archive": "openspec/changes/archive/2027-01-02-leave-text-field-on-press-outside/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-leave-text-field-on-press-outside/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "dc224429996a1ea6d3b47502e113d6a28d558128",
  "acceptanceScenarios": [
    "A press on the empty panel, beside the panel or on a preview leaves the focused field and keeps its text.",
    "A press on another control leaves the field and does that control's action; a press on another field moves to it.",
    "A press on the field, its clear button, the headset keyboard or the voice pill keeps the field.",
    "A fingertip pushed through the glass where no control is leaves the field; one in front of the glass does nothing.",
    "On the Gift Workshop's Card step a press outside From clears the voice focus, so the pill listens for commands again."
  ],
  "archiveDigest": "c2ffd18579bfb7d2db1d25781fec5805d87991a927a9e2e0cce7b14af563794a",
  "specDigest": "94e9e854ebe5e35b831c5ce930e692a3dceebbd6d0cdb6b6a17745f9fc835c5a",
  "tasksDigest": "5087c8a97dcded6c0efe57362dc9d8cded5bdf285936277b32fe9a6c476cbdea",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
