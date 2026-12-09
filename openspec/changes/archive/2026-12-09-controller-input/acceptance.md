# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- In a WebXR session a tracked controller's ray clicks a Button, drags a Slider and grabs grab or volume targets, with source controller.
- The Interactor holds any number of ray pointers with their own ids; the mouse keeps id -1 and its events, order and state unchanged.
- A hand and a controller hold different targets at once; putting controllers down ends their holds and hands take over in the same session.
- Controller buttons act only through a JSON mapping; the default binds trigger to press, grip to grab and the thumbstick to step, with menu unbound.
- Replacing the mapping at run time changes behaviour from the next frame, refuses invalid mappings with the path, and releases holds it unbinds.
- An input bound to an unknown action id reaches the app through onControllerAction as pressed and released or as an axis value.
- The move-panel and recenter-panel actions move the virtual panel nearer or farther within 0.2 to 1.5 m and place it in front again.
- Each tracked controller shows a thin ray and a hit cursor, drawn uncropped, and hides it without a pose or once gone.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "controller-input",
  "sourcePr": 163,
  "archive": "openspec/changes/archive/2026-12-09-controller-input/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-09-controller-input/acceptance.md",
  "finalizedDate": "2026-12-09",
  "specBaseSha": "225b8c14dfcf3a7f4c2ccce7893aede97a602ad3",
  "acceptanceScenarios": [
    "In a WebXR session a tracked controller's ray clicks a Button, drags a Slider and grabs grab or volume targets, with source controller.",
    "The Interactor holds any number of ray pointers with their own ids; the mouse keeps id -1 and its events, order and state unchanged.",
    "A hand and a controller hold different targets at once; putting controllers down ends their holds and hands take over in the same session.",
    "Controller buttons act only through a JSON mapping; the default binds trigger to press, grip to grab and the thumbstick to step, with menu unbound.",
    "Replacing the mapping at run time changes behaviour from the next frame, refuses invalid mappings with the path, and releases holds it unbinds.",
    "An input bound to an unknown action id reaches the app through onControllerAction as pressed and released or as an axis value.",
    "The move-panel and recenter-panel actions move the virtual panel nearer or farther within 0.2 to 1.5 m and place it in front again.",
    "Each tracked controller shows a thin ray and a hit cursor, drawn uncropped, and hides it without a pose or once gone."
  ],
  "archiveDigest": "84d64914da1be104b51259c8ac139ffab1d5e79391557e1b5777f3414086f1c9",
  "specDigest": "f1ea4af723ca22d37dc1453e5ef616f840e00001e2ad316dd2180aec5f24dd78",
  "tasksDigest": "1f01fda445a309f192a31928fd0b8710d37cd4338a778fc91b60a94b26717f81",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
