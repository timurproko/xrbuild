# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- While a test asks its question, the header camera photographs the test's app as in a normal run, and Recordings shows the photo without a reload.
- The status bar and a drawer opened from it are neither dimmed nor locked, while the page between the header and them stays locked.
- Nothing of the page between the header and the status bar or open drawer shows through the layer behind the test, in the light and dark themes and after the dialog is dragged.
- Copy image in the photo viewer puts the photo on the clipboard while the test keeps the same question.
- In a small window the test dialog keeps between the header and the open drawer, clear of the drawer's controls.
- Escape closes the photo viewer, then the drawer, and the test still waits on the same question.
- A photo taken during a test stays in Recordings after the test removes its copy of the app.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "debug-test-bottom-chrome",
  "sourcePr": 777,
  "archive": "openspec/changes/archive/2026-12-31-debug-test-bottom-chrome/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-debug-test-bottom-chrome/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "3b48fb0c27a13c2b2b12835746baabe47184f765",
  "acceptanceScenarios": [
    "While a test asks its question, the header camera photographs the test's app as in a normal run, and Recordings shows the photo without a reload.",
    "The status bar and a drawer opened from it are neither dimmed nor locked, while the page between the header and them stays locked.",
    "Nothing of the page between the header and the status bar or open drawer shows through the layer behind the test, in the light and dark themes and after the dialog is dragged.",
    "Copy image in the photo viewer puts the photo on the clipboard while the test keeps the same question.",
    "In a small window the test dialog keeps between the header and the open drawer, clear of the drawer's controls.",
    "Escape closes the photo viewer, then the drawer, and the test still waits on the same question.",
    "A photo taken during a test stays in Recordings after the test removes its copy of the app."
  ],
  "archiveDigest": "53faed533b4c3181c75d092341b3dd9e445471f1da3067292a4efca7cb825e6b",
  "specDigest": "e910f1cea6b2d7a64981caa52b77aec88510bc49f7c46477614ef5684d773a58",
  "tasksDigest": "abddc7429d61374eca10053385354f951b60a9843447697f5ffdc4142211dc22",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
