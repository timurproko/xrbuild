# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The six prerequisite resources carry zero marker occurrences, and the audit passes with the re-recorded pins
- The package check refuses a build-tool marker in a prerequisite resource copy under another name
- The dialog draws the same pixels and text as before

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "ds-class-names",
  "sourcePr": 450,
  "archive": "openspec/changes/archive/2026-12-24-ds-class-names/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-24-ds-class-names/acceptance.md",
  "finalizedDate": "2026-12-24",
  "specBaseSha": "127b978ef7be5c4e628a7ef5461892670d625ccd",
  "acceptanceScenarios": [
    "The six prerequisite resources carry zero marker occurrences, and the audit passes with the re-recorded pins",
    "The package check refuses a build-tool marker in a prerequisite resource copy under another name",
    "The dialog draws the same pixels and text as before"
  ],
  "archiveDigest": "9eea98b81b9e2cd719086aabdef71d8df7c0794ea09225974c003a6172e0bd10",
  "specDigest": "8fb0680b75290bd8856425c8d48aac2c91e95c1d9e9f1a3c99a368c0e246cde8",
  "tasksDigest": "af82537459e7b42d9714c077103114b7cd4d68f60fbac4691f9657cae24ccc66",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
