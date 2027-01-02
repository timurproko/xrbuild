# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The Update title, Close and Update stay visible while the list scrolls through changes and expanded Details.
- The shared progress log scrolls within the space left by the header and actions.
- The capture menu keeps its width and active checkmark and shows disabled Headset Video without explanation text or a tooltip.
- Pressing beside the Environment colour swatch leaves the picker closed, and keyboard and pointer access to the swatch still work.
- The VR Display card shows the standard divider above Environment and standard card padding below Color when there is no status or warning.
- Voice Assistant and Runtime switches centre in the same row height as their dropdowns, while standalone Environment Color keeps its compact row.
- The camera button keeps the same neutral divider as its neighbours in Ready, Recording and Stopping, including while hovered.
- The Debug Test window uses the Session corner grip on the bottom-right corner in every state and at minimum size, and dragging it still resizes the window.
- At 1920×2088 with Recordings open or closed, New project keeps its standard gap and card inset even when the list scrolls.
- Photo and video previews keep the existing header and use modal-sized More actions and Close beside a neutral platform label.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "keep-update-scroll-in-list",
  "sourcePr": 961,
  "archive": "openspec/changes/archive/2027-01-02-keep-update-scroll-in-list/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-keep-update-scroll-in-list/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "f747402c6cecf8053699e4268abea644b387488c",
  "acceptanceScenarios": [
    "The Update title, Close and Update stay visible while the list scrolls through changes and expanded Details.",
    "The shared progress log scrolls within the space left by the header and actions.",
    "The capture menu keeps its width and active checkmark and shows disabled Headset Video without explanation text or a tooltip.",
    "Pressing beside the Environment colour swatch leaves the picker closed, and keyboard and pointer access to the swatch still work.",
    "The VR Display card shows the standard divider above Environment and standard card padding below Color when there is no status or warning.",
    "Voice Assistant and Runtime switches centre in the same row height as their dropdowns, while standalone Environment Color keeps its compact row.",
    "The camera button keeps the same neutral divider as its neighbours in Ready, Recording and Stopping, including while hovered.",
    "The Debug Test window uses the Session corner grip on the bottom-right corner in every state and at minimum size, and dragging it still resizes the window.",
    "At 1920×2088 with Recordings open or closed, New project keeps its standard gap and card inset even when the list scrolls.",
    "Photo and video previews keep the existing header and use modal-sized More actions and Close beside a neutral platform label."
  ],
  "archiveDigest": "103bb4f72c5552482c7eba1ef2225879cd65f00bedfacc04b87441c1438370e2",
  "specDigest": "3b2fdb12a5b1b9bfc1f2484d58b6ed019220bb8fdae27cdfc792638737bf2a97",
  "tasksDigest": "08370737c2b964224e83e07b9b6e2b34f18886a5ddc340a5962194ff77b0cfec",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
