# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The Settings and App cards keep the DOM ids, classes and data attributes they had as HTML strings, so they look and work as before.
- A request for a .ts or .tsx file under the panel's UI folder returns JavaScript, an edited file is transformed again, and a syntax error returns an error response.
- Each design-system enhancer leaves controls inside a React root unchanged and still enhances the same controls outside one.
- A registered Settings section gets its own tab, panel, saved place in the tab order and attention dot.
- The design gallery shows the React building blocks and the Settings card's sections.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "react-settings-card",
  "sourcePr": 255,
  "archive": "openspec/changes/archive/2026-12-19-react-settings-card/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-19-react-settings-card/acceptance.md",
  "finalizedDate": "2026-12-19",
  "specBaseSha": "af34ef92be693935c9800da12851c8eb2a35caf0",
  "acceptanceScenarios": [
    "The Settings and App cards keep the DOM ids, classes and data attributes they had as HTML strings, so they look and work as before.",
    "A request for a .ts or .tsx file under the panel's UI folder returns JavaScript, an edited file is transformed again, and a syntax error returns an error response.",
    "Each design-system enhancer leaves controls inside a React root unchanged and still enhances the same controls outside one.",
    "A registered Settings section gets its own tab, panel, saved place in the tab order and attention dot.",
    "The design gallery shows the React building blocks and the Settings card's sections."
  ],
  "archiveDigest": "80da6f6c80edc7a5ae1a169d36c89cb4ab15151d563045fb6eb625531ad4c600",
  "specDigest": "678972abdda9327cdc3c4603b024e8f491669d8404112f727216e369b16bc401",
  "tasksDigest": "ec8e63807b502b91359d2aee546b86a9ddd50c6936d53f3e454783472a9125c5",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
