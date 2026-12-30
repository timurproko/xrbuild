# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- In a 390 px window the Debug workspace list shows Overlay then Tests, each on one line, inside the window, and Debug opens on Overlay.
- A long app name stays on one line, is cut at the window's edge at 390 px and shows whole at 1440 px.
- While a test runs, the page behind its dialog is not dimmed, the header's Stop works with the dialog open, and a dragged dialog keeps its place.
- The header shows Stop and Running with no Pause during a test, and Ready once no test runs.
- Results shows each run with its outcome, opens to its report and files, and deletes a run only after confirmation.
- The Pointer tab shows the Controller, Ray pointer and Dot groups with their switches at the right of the headings, and saved pointer settings keep their values.
- The Pointer preview's hand is at least as tall as the controller.
- The Cases header has the Apps sidebar header's height, top edge and full-width line at 390 and 1440 px, and opening search moves nothing.
- The Run card's header matches Prerequisites, and the workspace dropdown matches All platforms and is centred with the run control.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "debug-tests-workspace-polish",
  "sourcePr": 683,
  "archive": "openspec/changes/archive/2026-12-30-debug-tests-workspace-polish/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-30-debug-tests-workspace-polish/acceptance.md",
  "finalizedDate": "2026-12-30",
  "specBaseSha": "62c83cc6b303c9a1e7d8cee99e412816f2cd5a32",
  "acceptanceScenarios": [
    "In a 390 px window the Debug workspace list shows Overlay then Tests, each on one line, inside the window, and Debug opens on Overlay.",
    "A long app name stays on one line, is cut at the window's edge at 390 px and shows whole at 1440 px.",
    "While a test runs, the page behind its dialog is not dimmed, the header's Stop works with the dialog open, and a dragged dialog keeps its place.",
    "The header shows Stop and Running with no Pause during a test, and Ready once no test runs.",
    "Results shows each run with its outcome, opens to its report and files, and deletes a run only after confirmation.",
    "The Pointer tab shows the Controller, Ray pointer and Dot groups with their switches at the right of the headings, and saved pointer settings keep their values.",
    "The Pointer preview's hand is at least as tall as the controller.",
    "The Cases header has the Apps sidebar header's height, top edge and full-width line at 390 and 1440 px, and opening search moves nothing.",
    "The Run card's header matches Prerequisites, and the workspace dropdown matches All platforms and is centred with the run control."
  ],
  "archiveDigest": "9e12b1753d8918ffa376509bbb05e9164a96b12bc65202ce250f3571d7e2289d",
  "specDigest": "d1ded2d6ecdac240c8497f4107e543432c40a6c2640aa72dadce44ecb8596901",
  "tasksDigest": "2b63335178fa0d78692a07512062358bb476771d5a71b502abd151f22d91dc8e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
