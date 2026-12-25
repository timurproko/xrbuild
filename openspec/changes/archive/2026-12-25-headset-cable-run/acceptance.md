# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Pressing Run on a Headset app with a Quest on the cable opens the app in XR on the Quest from its last build.
- With no Quest connected the status reads No Quest connected and Run is off with the reason in its tooltip.
- With Dev server on, source edits show live on the Quest and a full reload opens the page in XR again.
- Choosing Wi-Fi with the Quest on the cable switches it to Wi-Fi once, and later runs reconnect without the cable.
- Pressing Stop closes the page on the Quest and removes the routes.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "headset-cable-run",
  "sourcePr": 550,
  "archive": "openspec/changes/archive/2026-12-25-headset-cable-run/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-headset-cable-run/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "258c963a613269d2a585639fe3d56bc1f36bbab5",
  "acceptanceScenarios": [
    "Pressing Run on a Headset app with a Quest on the cable opens the app in XR on the Quest from its last build.",
    "With no Quest connected the status reads No Quest connected and Run is off with the reason in its tooltip.",
    "With Dev server on, source edits show live on the Quest and a full reload opens the page in XR again.",
    "Choosing Wi-Fi with the Quest on the cable switches it to Wi-Fi once, and later runs reconnect without the cable.",
    "Pressing Stop closes the page on the Quest and removes the routes."
  ],
  "archiveDigest": "8a037be27d158f4eccb941dd52c766c0cbb898224ba06ca9b660251da7572080",
  "specDigest": "decf31f8471a6d129ad8b287d6ee360b2edf5667dd5ee8103cca5d265e638e72",
  "tasksDigest": "5a1893de2dbc7e92a0dd26df87a0a34a944091287e26726066986d6be47710fc",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
