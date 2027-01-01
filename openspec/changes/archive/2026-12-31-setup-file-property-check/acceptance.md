# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The build refuses a setup file that names the build tool, reaches an outside address or calls the panel transport.
- The build refuses a setup bundle input outside the setup's own folders.
- The package gate applies the build-tool marker rule to the setup resources like any other file.
- A shared UI change no longer needs a pinned hash re-recorded, so pull requests stop conflicting on it.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "setup-file-property-check",
  "sourcePr": 807,
  "archive": "openspec/changes/archive/2026-12-31-setup-file-property-check/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-setup-file-property-check/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "d0b9e2c100406cbeeb8b1b5dae6b0f4804b9e9ce",
  "acceptanceScenarios": [
    "The build refuses a setup file that names the build tool, reaches an outside address or calls the panel transport.",
    "The build refuses a setup bundle input outside the setup's own folders.",
    "The package gate applies the build-tool marker rule to the setup resources like any other file.",
    "A shared UI change no longer needs a pinned hash re-recorded, so pull requests stop conflicting on it."
  ],
  "archiveDigest": "f3fdbd689fe1561e2a480ad1c6d6040f4338a1ab73f9cbe111d21a94680ad992",
  "specDigest": "9fd748ff60dfecd57872ad900275717a4161fb9426fdecbd8bcce9ced77d0472",
  "tasksDigest": "6caeb2a4b652c3f28bd45fdb259373e1532e36701edbdfb3420e46a050b1e850",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
