# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Short commands said with 0.3 s of quiet before and 2.2 s after each are one sentence each in English, Russian, Ukrainian, Polish and German.
- A sentence in a chosen language is never refused because it sounds like a language that is not chosen.
- With Spoken language fixed, a sentence in another language is recognised in the fixed language, not refused.
- Clearly spoken English with English turned off runs nothing and is answered "not understood" in the person's language, with no language named.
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
  "specBaseSha": "9b21d7ecd084b1e3ae5d1a4f5a11707b9781bb5a",
  "acceptanceScenarios": [
    "Short commands said with 0.3 s of quiet before and 2.2 s after each are one sentence each in English, Russian, Ukrainian, Polish and German.",
    "A sentence in a chosen language is never refused because it sounds like a language that is not chosen.",
    "With Spoken language fixed, a sentence in another language is recognised in the fixed language, not refused.",
    "Clearly spoken English with English turned off runs nothing and is answered \"not understood\" in the person's language, with no language named.",
    "A sentence keeps the language of the sentences before it unless the whole sentence is clearly another."
  ],
  "archiveDigest": "d4eff9932a093e3884e3f32f887408202a599fa3b2ec78dc53c4eeda8cbb0114",
  "specDigest": "377f83d888ace13fdde47b686d8cdac854c16fec3c06d1d98e153d6dcfcd3ba5",
  "tasksDigest": "fe0c3c14d01657b263c007cf7b1f148e3ee53e45708a3a2ec2a1828520b5a4b4",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
