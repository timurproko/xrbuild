# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Shipped host and core plugin binaries are named app-host.exe and app_*.dll with app_ exports, and older xrb_ plugins still load with a logged warning.
- A Desktop package built from this branch passes the leak gate with no host exception; only the reviewed compatibility names remain in the host.
- Machines with a host built before this change are asked to Rebuild once, because the producer pin and portable policy changed.
- String literals in shipped native sources are checked on every pull request against the build-tool name rule in docs/confidentiality.md.
- Development snapshots prepare even when a plugin was built with another SDK; that plugin shows as not built until Rebuild.
- Rebuild installs workspace packages that no longer match the lockfile, so plugin packagers such as a station platform load after it.
- Rebuild needed notices stay hidden while a rebuild or update runs, and successful progress dialogs end with one primary Close.
- The development Preparing page and the build dialogs show progress in their title and description as designed.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "neutral-runtime-names",
  "sourcePr": 130,
  "archive": "openspec/changes/archive/2026-12-05-neutral-runtime-names/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-05-neutral-runtime-names/acceptance.md",
  "finalizedDate": "2026-12-05",
  "specBaseSha": "7067bac6262b5dc4fa9ecff4e82c4f5e98a9beed",
  "acceptanceScenarios": [
    "Shipped host and core plugin binaries are named app-host.exe and app_*.dll with app_ exports, and older xrb_ plugins still load with a logged warning.",
    "A Desktop package built from this branch passes the leak gate with no host exception; only the reviewed compatibility names remain in the host.",
    "Machines with a host built before this change are asked to Rebuild once, because the producer pin and portable policy changed.",
    "String literals in shipped native sources are checked on every pull request against the build-tool name rule in docs/confidentiality.md.",
    "Development snapshots prepare even when a plugin was built with another SDK; that plugin shows as not built until Rebuild.",
    "Rebuild installs workspace packages that no longer match the lockfile, so plugin packagers such as a station platform load after it.",
    "Rebuild needed notices stay hidden while a rebuild or update runs, and successful progress dialogs end with one primary Close.",
    "The development Preparing page and the build dialogs show progress in their title and description as designed."
  ],
  "archiveDigest": "0cc7775184ea8d929fa63faac2c5c151c28af84a3d410418f74c51ce43640641",
  "specDigest": "c454335ca10a75285b1795aa38f13ed13890c532538a0a891c9f2a8db1eda220",
  "tasksDigest": "ea1493d8ea8da57bbf886237eba8c5ee63f1c02b5c35f1ae471ae95a043caf4e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
