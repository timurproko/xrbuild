# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The old panel stays usable during preparation and the existing view resumes without a restart dialog.
- HTTP requests and WebSocket upgrades survive transfer and the event stream reconnects once.
- Confirmed file changes stop at a safe boundary, and in-place setup finishes before a deferred restart begins preparing.
- A failed preparation keeps the current panel ready and exposes a working Restart action.
- The shortcuts and snapshot wrapper keep the front on warm restart, replace it when its files change, and close the listener at Quit.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "warm-panel-handoff",
  "sourcePr": 314,
  "archive": "openspec/changes/archive/2026-12-20-warm-panel-handoff/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-20-warm-panel-handoff/acceptance.md",
  "finalizedDate": "2026-12-20",
  "specBaseSha": "fd19d4051f9a89310b56a8ffe92b8c3068e1c292",
  "acceptanceScenarios": [
    "The old panel stays usable during preparation and the existing view resumes without a restart dialog.",
    "HTTP requests and WebSocket upgrades survive transfer and the event stream reconnects once.",
    "Confirmed file changes stop at a safe boundary, and in-place setup finishes before a deferred restart begins preparing.",
    "A failed preparation keeps the current panel ready and exposes a working Restart action.",
    "The shortcuts and snapshot wrapper keep the front on warm restart, replace it when its files change, and close the listener at Quit."
  ],
  "archiveDigest": "7c7043ccfe3e66a3e92602b7136b8fe93914c3a2748c9cd6176c0bec54b54a46",
  "specDigest": "d8712ee1d698da6443e056fe25b6db20c06ede7843d5e9df9af4fde790045650",
  "tasksDigest": "a730fd38f0cd67d5f2334d6a932530562f31f48324e3c6ca6ba97865b2e5f859",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
