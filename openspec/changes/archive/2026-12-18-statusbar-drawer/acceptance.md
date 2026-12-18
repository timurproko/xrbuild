# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The status bar alone switches the drawer, highlights the visible view and collapses it when the active tab is pressed again.
- The drawer header shows only the active title in the former tab-label style without an underline, alongside its counters and controls.
- Dragging or using Alt with Left or Right saves the tab order across pages and reloads, including when Recordings registers later.
- Keyboard navigation follows the displayed order, each tab labels its own panel, and dismissal from within the drawer returns focus to its tab.
- Slow plugin checks and older servers' temporary read refusals refresh in place without status text, toasts or announcements.
- A refused action asks the person to wait and retry without referring to a progress notice or replaying the action.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "statusbar-drawer",
  "sourcePr": 250,
  "archive": "openspec/changes/archive/2026-12-18-statusbar-drawer/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-18-statusbar-drawer/acceptance.md",
  "finalizedDate": "2026-12-18",
  "specBaseSha": "31bae8cb87d732bfb58fd96e537d4208787440c2",
  "acceptanceScenarios": [
    "The status bar alone switches the drawer, highlights the visible view and collapses it when the active tab is pressed again.",
    "The drawer header shows only the active title in the former tab-label style without an underline, alongside its counters and controls.",
    "Dragging or using Alt with Left or Right saves the tab order across pages and reloads, including when Recordings registers later.",
    "Keyboard navigation follows the displayed order, each tab labels its own panel, and dismissal from within the drawer returns focus to its tab.",
    "Slow plugin checks and older servers' temporary read refusals refresh in place without status text, toasts or announcements.",
    "A refused action asks the person to wait and retry without referring to a progress notice or replaying the action."
  ],
  "archiveDigest": "052ffd01ac591d96909f5cbdd34152f45ba9f51fadaebf1f6e06ed554987f7a2",
  "specDigest": "e468d097b1a7e1aefc55d26e8cb31de339a14617b9ded4e2d733ad94d4e16f36",
  "tasksDigest": "50c91ce7941013b62520ea09fe01f6fb0389f4619296ddccd7a30f1e000697f2",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
