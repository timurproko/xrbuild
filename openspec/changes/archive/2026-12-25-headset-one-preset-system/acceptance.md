# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Choosing, saving or resetting a Headset Run preset also sets both controllers' bindings.
- The Controllers section has no preset menu of its own, and a binding edit marks the Run settings Custom.
- Headset Publish, Build and Export use the Run bindings, named after the preset or Custom, else the app's own mapping.
- Each controller schema a workspace kept becomes a Headset Run preset once, and existing Run presets are unchanged.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "headset-one-preset-system",
  "sourcePr": 521,
  "archive": "openspec/changes/archive/2026-12-25-headset-one-preset-system/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-headset-one-preset-system/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "f82f2be1634e799a6063d472e4029a2ab158a3b1",
  "acceptanceScenarios": [
    "Choosing, saving or resetting a Headset Run preset also sets both controllers' bindings.",
    "The Controllers section has no preset menu of its own, and a binding edit marks the Run settings Custom.",
    "Headset Publish, Build and Export use the Run bindings, named after the preset or Custom, else the app's own mapping.",
    "Each controller schema a workspace kept becomes a Headset Run preset once, and existing Run presets are unchanged."
  ],
  "archiveDigest": "426bf766cb50a6edf4705457e67aeab56d63ca89fbcf51ff3784672d677fb9e4",
  "specDigest": "6690c61bdd5c212a786325348a9176dc51c8676b5e1b425ff6a881e85b5c181c",
  "tasksDigest": "e520494053080e8b367d66db42258f34d545deb149324af54511487114bded9e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
