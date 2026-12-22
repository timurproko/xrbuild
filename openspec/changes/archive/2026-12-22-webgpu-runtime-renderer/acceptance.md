# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- An app that sets renderer webgpu draws with WebGPURenderer after init, and apps without it keep WebGLRenderer.
- Runtime Render has a Backend field and the app-backend launch parameter that Run presets carry.
- Each WebGPU run prints one render line naming the backend and adapter.
- Hands, cursor and app draw layers draw whole over the scene on both renderers.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "webgpu-runtime-renderer",
  "sourcePr": 378,
  "archive": "openspec/changes/archive/2026-12-22-webgpu-runtime-renderer/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-webgpu-runtime-renderer/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "82afd612780ab96459051789d3a1bea223d28fe4",
  "acceptanceScenarios": [
    "An app that sets renderer webgpu draws with WebGPURenderer after init, and apps without it keep WebGLRenderer.",
    "Runtime Render has a Backend field and the app-backend launch parameter that Run presets carry.",
    "Each WebGPU run prints one render line naming the backend and adapter.",
    "Hands, cursor and app draw layers draw whole over the scene on both renderers."
  ],
  "archiveDigest": "3273956c3522ce858e810003fed19b00a926d1717624b63197e9985f205ece68",
  "specDigest": "bcf24a558b5e1da8b189980062ba952d219bc76711cc8bd680bd2e28afac16bc",
  "tasksDigest": "5af361915b08d6982812470d5d680763d175bf72b4853a665113ce5b21de2ef8",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
