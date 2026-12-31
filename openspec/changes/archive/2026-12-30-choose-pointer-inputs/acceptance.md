# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A Headset app's Pointer tab shows a Controller switch while Input has Controllers: on draws the realistic controller, off draws none.
- Ray pointer and Dot each have a Mode of Hands and Controllers that offers only the inputs Input has and keeps a hidden input's choice.
- Dot reads Mode, colour circle, then a round style item showing the chosen style in the dot's colour; both Modes end at one edge.
- A Mode at None draws nothing for it and leaves its colour, and Dot's style and Scale, visible but disabled.
- A hand's dot shows with or without its ray; without the ray the hand still points and pinches where its dot is.
- Apps and presets saved before keep how they look; only new combinations store controllerRay false, handDot or controllerDot.
- No app starts with a hand dot unless it had a hand ray with its dot on; picking Hands in Dot's Mode gives each hand a dot.
- Each choice changes a running headset app for that run and reaches Run, Build, Publish, source export, presets and Reset.
- The Runtime card's Controllers section, its heading and its tab, reads Controller.
- Debug Tests Live Pointer turns the Controller switch off and on and sets both Modes while the app runs, asking after each.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "choose-pointer-inputs",
  "sourcePr": 731,
  "archive": "openspec/changes/archive/2026-12-30-choose-pointer-inputs/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-30-choose-pointer-inputs/acceptance.md",
  "finalizedDate": "2026-12-30",
  "specBaseSha": "87acca819cad3d1ce817f1e9c7b034ce2aab7c14",
  "acceptanceScenarios": [
    "A Headset app's Pointer tab shows a Controller switch while Input has Controllers: on draws the realistic controller, off draws none.",
    "Ray pointer and Dot each have a Mode of Hands and Controllers that offers only the inputs Input has and keeps a hidden input's choice.",
    "Dot reads Mode, colour circle, then a round style item showing the chosen style in the dot's colour; both Modes end at one edge.",
    "A Mode at None draws nothing for it and leaves its colour, and Dot's style and Scale, visible but disabled.",
    "A hand's dot shows with or without its ray; without the ray the hand still points and pinches where its dot is.",
    "Apps and presets saved before keep how they look; only new combinations store controllerRay false, handDot or controllerDot.",
    "No app starts with a hand dot unless it had a hand ray with its dot on; picking Hands in Dot's Mode gives each hand a dot.",
    "Each choice changes a running headset app for that run and reaches Run, Build, Publish, source export, presets and Reset.",
    "The Runtime card's Controllers section, its heading and its tab, reads Controller.",
    "Debug Tests Live Pointer turns the Controller switch off and on and sets both Modes while the app runs, asking after each."
  ],
  "archiveDigest": "1df8fb7c61034057a9acd1da485282075c8c88e2f0b1a5d1497e2f08f26bb415",
  "specDigest": "b191052519fcc88d2d1d6eb5c3988c090ff292cf09388318d03935cd95c4d8a6",
  "tasksDigest": "fff851f916ad9927b4a9782bd4bf4cdea12f3a12e09290b1717ff2255af5d8b7",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
