# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Apps built from the core workspace and embedded apps use three.js 0.188.0. WebGL apps keep WebGLRenderer; the visible change is a faint ambient sheen on shiny lit surfaces in scenes with ambient or hemisphere light, accepted by the captain.
- Pull request CI passes: frozen installs, type checks, package tests, embedded boundaries and browser rendering tests.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "threejs-r188-upgrade",
  "sourcePr": 352,
  "archive": "openspec/changes/archive/2026-12-21-threejs-r188-upgrade/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-21-threejs-r188-upgrade/acceptance.md",
  "finalizedDate": "2026-12-21",
  "specBaseSha": "43cbdf459b5e220fe7a256252d9c1c51cec1ef4d",
  "acceptanceScenarios": [
    "Apps built from the core workspace and embedded apps use three.js 0.188.0. WebGL apps keep WebGLRenderer; the visible change is a faint ambient sheen on shiny lit surfaces in scenes with ambient or hemisphere light, accepted by the captain.",
    "Pull request CI passes: frozen installs, type checks, package tests, embedded boundaries and browser rendering tests."
  ],
  "archiveDigest": "dba82fd62591722e0811cc8ccf3f23ee30439b733819bcab4b6cef87dec3737c",
  "specDigest": "3b3bab57c0a1a8c80c6898cee12a89b022756649cd0b02690bdcf83c74078cee",
  "tasksDigest": "ca6af29ec3bbc2eaa071887f993c6409bfdb1ae33d1c15c558042bf4901529e0",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
