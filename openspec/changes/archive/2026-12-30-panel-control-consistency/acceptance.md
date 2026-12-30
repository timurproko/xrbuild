# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Folding or unfolding the Runtime or App card passes through in-between heights with the tab switch's transition and ends at the card's natural height.
- What sits below a folding card follows its edge on every frame, and a second press mid-fold turns back from the current height.
- Reduced motion folds and unfolds the Runtime and App cards straight to their new height.
- The Build Fullscreen requirement places Fullscreen in General, with no Build toggle beside the package mode dropdown.
- Build's Embedded pill is as wide while its choice saves as before and after, with the spinner where the chevron was.
- A pill with room opens its list from its left edge, and Build's pill at the card's right edge opens its list from its right edge, inside the card, in wide and narrow windows.
- With two rows on Build and on Publish, their buttons sit at the same place on Desktop, Station and Headset, and the Embedded pill is centred on the Platform tabs.
- While the panel reloads, Play is the grey of the disabled Pause at rest, hovered and pressed, with the default cursor and its tooltip; once back, Play is blue.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "panel-control-consistency",
  "sourcePr": 703,
  "archive": "openspec/changes/archive/2026-12-30-panel-control-consistency/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-30-panel-control-consistency/acceptance.md",
  "finalizedDate": "2026-12-30",
  "specBaseSha": "e31dd703a0017008f347381a194f9f4dc0e0374f",
  "acceptanceScenarios": [
    "Folding or unfolding the Runtime or App card passes through in-between heights with the tab switch's transition and ends at the card's natural height.",
    "What sits below a folding card follows its edge on every frame, and a second press mid-fold turns back from the current height.",
    "Reduced motion folds and unfolds the Runtime and App cards straight to their new height.",
    "The Build Fullscreen requirement places Fullscreen in General, with no Build toggle beside the package mode dropdown.",
    "Build's Embedded pill is as wide while its choice saves as before and after, with the spinner where the chevron was.",
    "A pill with room opens its list from its left edge, and Build's pill at the card's right edge opens its list from its right edge, inside the card, in wide and narrow windows.",
    "With two rows on Build and on Publish, their buttons sit at the same place on Desktop, Station and Headset, and the Embedded pill is centred on the Platform tabs.",
    "While the panel reloads, Play is the grey of the disabled Pause at rest, hovered and pressed, with the default cursor and its tooltip; once back, Play is blue."
  ],
  "archiveDigest": "cb0af0f0dc195365d854f16dfcc5ba8ee93aab439f62f22a4dbf2791a3941599",
  "specDigest": "ee1fc05ac12cab627578d8633966c98e32ffc6c8a47405e6ad409d56093b1634",
  "tasksDigest": "05855f69d88f1afcc6bf2ff528846cc3d2905c90eb3eea6804956d3f6888a5a1",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
