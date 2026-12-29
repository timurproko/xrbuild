# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A stale managed offline cache offers the existing licensed Packaging library install after helper verification and becomes ready after refresh.
- The licensed helper step promotes only a verified replacement and leaves linked paths and failed or cancelled replacements intact.
- Headset Build remains offline, and current caches and custom toolchains are not prompted to refresh.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "headset-setup-cache-repair",
  "sourcePr": 646,
  "archive": "openspec/changes/archive/2026-12-29-headset-setup-cache-repair/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-29-headset-setup-cache-repair/acceptance.md",
  "finalizedDate": "2026-12-29",
  "specBaseSha": "d7e7ce8d8a0b8042eff836a5bef12562c5799877",
  "acceptanceScenarios": [
    "A stale managed offline cache offers the existing licensed Packaging library install after helper verification and becomes ready after refresh.",
    "The licensed helper step promotes only a verified replacement and leaves linked paths and failed or cancelled replacements intact.",
    "Headset Build remains offline, and current caches and custom toolchains are not prompted to refresh."
  ],
  "archiveDigest": "f6c68243b6b1bf7c3bed00b90eeceff58eace05f26e9cd4b7e750d7d3c264d47",
  "specDigest": "5340865e78be3b5ce6a6c7a5cef2688871fa832511d316812c9af62b51ec0c78",
  "tasksDigest": "77f59c50d98c56d8fb6bab6211d6e95245bce2a4604743a8c9f749ba3df2ad08",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
