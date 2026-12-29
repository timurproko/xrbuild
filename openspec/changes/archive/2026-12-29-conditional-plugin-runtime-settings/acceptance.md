# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A runtime visibility condition names another runtime setting and a value allowed by its declaration.
- Changing the engine shows or hides the normal fallback switch on both settings surfaces without resetting its saved value.
- Existing destination configuration and settings used outside the panel keep their behavior.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "conditional-plugin-runtime-settings",
  "sourcePr": 648,
  "archive": "openspec/changes/archive/2026-12-29-conditional-plugin-runtime-settings/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-29-conditional-plugin-runtime-settings/acceptance.md",
  "finalizedDate": "2026-12-29",
  "specBaseSha": "d7e7ce8d8a0b8042eff836a5bef12562c5799877",
  "acceptanceScenarios": [
    "A runtime visibility condition names another runtime setting and a value allowed by its declaration.",
    "Changing the engine shows or hides the normal fallback switch on both settings surfaces without resetting its saved value.",
    "Existing destination configuration and settings used outside the panel keep their behavior."
  ],
  "archiveDigest": "3c31310399c014e6ed0d52e8599cfccde00d2a13798ae27097575fbe9c8a3c67",
  "specDigest": "e817fcf6ed487127e8e6bc5376aa24b2970d64e836e213ca9c74c6c44513bcb3",
  "tasksDigest": "dc180d4735f174cb605e3a1906562243375578ff57defc92596912b34b5ce5f3",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
