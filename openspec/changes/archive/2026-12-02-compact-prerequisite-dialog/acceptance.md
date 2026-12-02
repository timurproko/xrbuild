# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Header, details and controls use a shared token-based 16px gap, and compact logs fit content between 112px and 168px with scrolling.
- Install and Cancel have centered captions in one right-aligned slot beside the file picker, with the same alignment for plans requiring no file.
- Successful setup hides the complete file and action section while leaving the status header, copyable details and corner close control.
- Required-file upload, status states, copying, keyboard focus, X and Escape, cancellation and resume, refresh and Reinstall retain their behavior.
- Light and dark layouts keep controls inside the dialog with long file names and logs at normal, 380px and 320px widths.
- Rebuild and job progress share the section rhythm while retaining fixed-height streaming logs and their existing actions.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "compact-prerequisite-dialog",
  "sourcePr": 110,
  "archive": "openspec/changes/archive/2026-12-02-compact-prerequisite-dialog/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-02-compact-prerequisite-dialog/acceptance.md",
  "finalizedDate": "2026-12-02",
  "specBaseSha": "0db6b78b432e47a7131a1704b39b1a4b5f2447d7",
  "acceptanceScenarios": [
    "Header, details and controls use a shared token-based 16px gap, and compact logs fit content between 112px and 168px with scrolling.",
    "Install and Cancel have centered captions in one right-aligned slot beside the file picker, with the same alignment for plans requiring no file.",
    "Successful setup hides the complete file and action section while leaving the status header, copyable details and corner close control.",
    "Required-file upload, status states, copying, keyboard focus, X and Escape, cancellation and resume, refresh and Reinstall retain their behavior.",
    "Light and dark layouts keep controls inside the dialog with long file names and logs at normal, 380px and 320px widths.",
    "Rebuild and job progress share the section rhythm while retaining fixed-height streaming logs and their existing actions."
  ],
  "archiveDigest": "5bbd585872bbb5c8836585b9c952f4b321512c771f96cc69c3583c62d3fb169c",
  "specDigest": "ae870ac9e61b6bdff74bef2722083a216d01640820a0f9109fa377e944ccbd85",
  "tasksDigest": "855aebf654848930a0d5c1496147e737c6eb54257fa03e2fbb6eb79c7ac4ef4a",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
