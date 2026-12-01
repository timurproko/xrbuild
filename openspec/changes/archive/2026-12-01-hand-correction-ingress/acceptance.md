# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Off preserves existing input and gesture traces without invoking a correction callback or copying a capture.
- Both filtering policies are supported, and pre-filter samples preserve accepted bone lengths after SDK filtering and prediction.
- Held joints cannot initiate computed gestures; provider scores, native gesture policy and raw recording bytes retain their meaning.
- Hands and managed apps share preset-bound correction delivery, checked live artifacts, safe reset fences and repeated-failure raw bypass.
- Experimental refiner is explicitly selectable and Off by default; a shared registration hook accepts independent correctors.
- The Hands-only raw overlay reuses Display checkboxes and never feeds interaction or mesh; corrected replay and distribution snapshots remain deferred.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "hand-correction-ingress",
  "sourcePr": 98,
  "archive": "openspec/changes/archive/2026-12-01-hand-correction-ingress/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-01-hand-correction-ingress/acceptance.md",
  "finalizedDate": "2026-12-01",
  "specBaseSha": "12f6c58719774245fd17997fb478091d87b20659",
  "acceptanceScenarios": [
    "Off preserves existing input and gesture traces without invoking a correction callback or copying a capture.",
    "Both filtering policies are supported, and pre-filter samples preserve accepted bone lengths after SDK filtering and prediction.",
    "Held joints cannot initiate computed gestures; provider scores, native gesture policy and raw recording bytes retain their meaning.",
    "Hands and managed apps share preset-bound correction delivery, checked live artifacts, safe reset fences and repeated-failure raw bypass.",
    "Experimental refiner is explicitly selectable and Off by default; a shared registration hook accepts independent correctors.",
    "The Hands-only raw overlay reuses Display checkboxes and never feeds interaction or mesh; corrected replay and distribution snapshots remain deferred."
  ],
  "archiveDigest": "83b4cc3a8de61a5383fc2226742a3c153f930986ace1fc72f76b4e7c1aed1019",
  "specDigest": "a29e4daf532e1e79d69de3b4b0da97ee6b80494f0c8cf8fe85a73afb5dd4965d",
  "tasksDigest": "3691d802b0ef08dde7adec09b6b24996e7401a7a3b6033b249de6b4dc393aa20",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
