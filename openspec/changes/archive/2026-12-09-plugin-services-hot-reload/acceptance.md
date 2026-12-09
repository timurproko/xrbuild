# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- A changed bundled publisher answers with its new code through the HTTP API after Rebuild, from the same panel instance.
- The old publisher closes once before the new module loads, and the Localhost publisher serves on the same port again.
- A package without xrBuild.reload in-place, a failing close, a status read that hangs or a broken module restarts the panel.
- Workspace package installs, workspace-origin code changes and panel code changes still restart the panel.
- Rebuild of case 3 measured 8.4 s plugin services reload against a 9.2 s panel restart; discovery itself dominates both.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "plugin-services-hot-reload",
  "sourcePr": 158,
  "archive": "openspec/changes/archive/2026-12-09-plugin-services-hot-reload/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-09-plugin-services-hot-reload/acceptance.md",
  "finalizedDate": "2026-12-09",
  "specBaseSha": "fa6e754cc2f19db952649d2f9734d240ef0d0a7d",
  "acceptanceScenarios": [
    "A changed bundled publisher answers with its new code through the HTTP API after Rebuild, from the same panel instance.",
    "The old publisher closes once before the new module loads, and the Localhost publisher serves on the same port again.",
    "A package without xrBuild.reload in-place, a failing close, a status read that hangs or a broken module restarts the panel.",
    "Workspace package installs, workspace-origin code changes and panel code changes still restart the panel.",
    "Rebuild of case 3 measured 8.4 s plugin services reload against a 9.2 s panel restart; discovery itself dominates both."
  ],
  "archiveDigest": "46dca93c6087054ceeec23b689a66279bb1ed8d091ffdf008d61ba987e652a3c",
  "specDigest": "e8e661c8540c2979c90f7aaa1d70fe800f56f0b1d0dbc48e327e92f1ef100361",
  "tasksDigest": "57697bfabd9aa960759816e3f30950acfb04712dc41b25fa9461753bbbcf5ce9",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
