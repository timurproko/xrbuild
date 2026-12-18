# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The status bar alone switches the drawer, highlights the visible view and collapses it when the active tab is pressed again.
- The drawer header shows only the active title in the former tab-label style without an underline, alongside its counters and controls.
- Dragging or using Alt with Left or Right saves the tab order across pages and reloads, including when Recordings registers later.
- Keyboard navigation follows the displayed order, each tab labels its own panel, and dismissal from within the drawer returns focus to its tab.
- Slow plugin checks and older servers' temporary read refusals refresh in place without a Checking plugins progress notice in the status bar or a toast.
- Discovery errors retain their recovery notifications, and refused actions keep their existing retry guidance without automatic replay.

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
    "Slow plugin checks and older servers' temporary read refusals refresh in place without a Checking plugins progress notice in the status bar or a toast.",
    "Discovery errors retain their recovery notifications, and refused actions keep their existing retry guidance without automatic replay."
  ],
  "archiveDigest": "a176945ed514501f1484edb87a83e4db16e3a866c5d6c412cab56f76adcf753b",
  "specDigest": "7999f8e5462765d02f0be556648b79397fe0e6ae61c9042ac09acf43175dadf8",
  "tasksDigest": "96457d4a55a05722218484e66bb366b66f10354df6e1a2ba4d6bfc6f6bdb8805",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
