# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- An ahead-only checkout has nothing to pull and shows no warning in Update or its tooltip; divergence, dirty source collisions and failed fetches retain specific recovery guidance.
- The originating panel restarts when idle even after Later and a page reload, and explicit confirmation stops only the named app without interrupting blocking maintenance.
- A successful Update can leave workspace plugin work pending activation; the replacement resumes only that step on matching sources without fetching again or causing another restart.
- Text settings preserve valid strings through idle save, launch, delivery and a managed live override; invalid values leave the last valid setting unchanged.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "update-restart-flow",
  "sourcePr": 226,
  "archive": "openspec/changes/archive/2026-12-16-update-restart-flow/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-16-update-restart-flow/acceptance.md",
  "finalizedDate": "2026-12-16",
  "specBaseSha": "bb94730221fe2508d699a37ad37f40f9cd6b71ce",
  "acceptanceScenarios": [
    "An ahead-only checkout has nothing to pull and shows no warning in Update or its tooltip; divergence, dirty source collisions and failed fetches retain specific recovery guidance.",
    "The originating panel restarts when idle even after Later and a page reload, and explicit confirmation stops only the named app without interrupting blocking maintenance.",
    "A successful Update can leave workspace plugin work pending activation; the replacement resumes only that step on matching sources without fetching again or causing another restart.",
    "Text settings preserve valid strings through idle save, launch, delivery and a managed live override; invalid values leave the last valid setting unchanged."
  ],
  "archiveDigest": "8d657e113c2cfd7a1195266fe20542034db0787311428ac3ffbc6eece9a729f6",
  "specDigest": "3d2533e43ef582e179cbc460b6a4fcf1db3a98799b5acb2ae2d98d69016e177a",
  "tasksDigest": "a64dd12d74816a46a298e49ce0405fbe235e311fe6bc460b64c2408af2b5f4e6",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
