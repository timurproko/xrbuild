# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- A late native IME end publishes its commit once and in order, and a stale end cannot settle a newer or page-forged composition.
- A capture-loss cancel is never published before its down; past the 250 ms deadline the source ends with capture-order-lost.
- Desktop Pause and Resume are applied by a document frame hook and published as in-band control records with sequence watermarks.
- A run whose hook owns Pause never receives the runtime kPause=1, and other runs keep the legacy Pause bytes unchanged.
- The panel marks Pause unknown at intent and changes run state only from matching receipts, never by resending a command.
- An edge without an applied record within five seconds retires the source with control-unconfirmed while the app keeps running.
- Sources report captureReady true only with a mapped clock, verified applied state, mouse or keyboard kinds and no pending control.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "input-recorder-desktop-controls",
  "sourcePr": 194,
  "archive": "openspec/changes/archive/2026-12-12-input-recorder-desktop-controls/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-12-input-recorder-desktop-controls/acceptance.md",
  "finalizedDate": "2026-12-12",
  "specBaseSha": "692dad844bd603c12c75da679f4f3885550d05a8",
  "acceptanceScenarios": [
    "A late native IME end publishes its commit once and in order, and a stale end cannot settle a newer or page-forged composition.",
    "A capture-loss cancel is never published before its down; past the 250 ms deadline the source ends with capture-order-lost.",
    "Desktop Pause and Resume are applied by a document frame hook and published as in-band control records with sequence watermarks.",
    "A run whose hook owns Pause never receives the runtime kPause=1, and other runs keep the legacy Pause bytes unchanged.",
    "The panel marks Pause unknown at intent and changes run state only from matching receipts, never by resending a command.",
    "An edge without an applied record within five seconds retires the source with control-unconfirmed while the app keeps running.",
    "Sources report captureReady true only with a mapped clock, verified applied state, mouse or keyboard kinds and no pending control."
  ],
  "archiveDigest": "4880a8bf96956c9f0aa3e8da20878780ff4f5806bf4ce38b265ba71b9854044e",
  "specDigest": "dc1a0ecb48c547a5034640027774223eb5b02c1dee53ff7b32ff3a46479be64c",
  "tasksDigest": "80b2dda147600cf31f71d893c5b6c5745eec01779a0829d2b17866b474f1343c",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
