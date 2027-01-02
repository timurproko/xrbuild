# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Short commands said with 0.3 s of quiet before and 2.2 s after each are one sentence each in English, Russian, Ukrainian, Polish and German.
- A sentence in a chosen language is never refused because it sounds like a language that is not chosen.
- With Spoken language fixed, a sentence in another language is recognised in the fixed language, not refused.
- Clearly spoken English with English turned off is refused and runs nothing.
- A sentence keeps the language of the sentences before it unless the whole sentence is clearly another.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "close-voice-commands",
  "sourcePr": 971,
  "archive": "openspec/changes/archive/2027-01-02-close-voice-commands/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-close-voice-commands/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "dc224429996a1ea6d3b47502e113d6a28d558128",
  "acceptanceScenarios": [
    "Short commands said with 0.3 s of quiet before and 2.2 s after each are one sentence each in English, Russian, Ukrainian, Polish and German.",
    "A sentence in a chosen language is never refused because it sounds like a language that is not chosen.",
    "With Spoken language fixed, a sentence in another language is recognised in the fixed language, not refused.",
    "Clearly spoken English with English turned off is refused and runs nothing.",
    "A sentence keeps the language of the sentences before it unless the whole sentence is clearly another."
  ],
  "archiveDigest": "9150b550e0f826936e96f100fdd9faa253b3458de64dee5d562f849c995faa94",
  "specDigest": "2685ba9926e7bc7fb40516e02c370729440fccae09af014196689c90650050e0",
  "tasksDigest": "a2a3dcfc23b9ed86480b4ee76dbcf47e2c19ef80a8f467c8623be91431d3090a",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
