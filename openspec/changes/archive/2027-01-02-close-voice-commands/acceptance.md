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
  "archiveDigest": "1717ec9bae391b7e28364c15c0441570f7b0d04f447c34b4924bc8743bedcff8",
  "specDigest": "00352690bf2517a34d3f55cb70edc72de05ec3a18e5d10a94e68906149b68306",
  "tasksDigest": "fe0c3c14d01657b263c007cf7b1f148e3ee53e45708a3a2ec2a1828520b5a4b4",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
