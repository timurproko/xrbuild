# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Update appears in the status bar only after the panel has read the list it opens, fetching only origin's default branch into its tracking ref.
- Clicking Update opens the list at once with no checking step, even while origin is slow, under "Checked origin" and the age of the read.
- The open list refreshes quietly from origin, and a refresh that fails leaves the list as it was.
- A newer commit found while Update shows keeps the current offer and list until its own list is read, and is offered then.
- A failed early read keeps Update hidden with no notice and is retried after 30 seconds, doubling up to five minutes.
- Update opened with no list read, from a maintenance link, still shows the checking step first.
- Update still applies exactly the commits of the list shown and fetches again before applying them.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "ready-update-list",
  "sourcePr": 759,
  "archive": "openspec/changes/archive/2026-12-31-ready-update-list/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-ready-update-list/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "28673e5b9eab0b959d111d6ae93b470745737f9c",
  "acceptanceScenarios": [
    "Update appears in the status bar only after the panel has read the list it opens, fetching only origin's default branch into its tracking ref.",
    "Clicking Update opens the list at once with no checking step, even while origin is slow, under \"Checked origin\" and the age of the read.",
    "The open list refreshes quietly from origin, and a refresh that fails leaves the list as it was.",
    "A newer commit found while Update shows keeps the current offer and list until its own list is read, and is offered then.",
    "A failed early read keeps Update hidden with no notice and is retried after 30 seconds, doubling up to five minutes.",
    "Update opened with no list read, from a maintenance link, still shows the checking step first.",
    "Update still applies exactly the commits of the list shown and fetches again before applying them."
  ],
  "archiveDigest": "df013e2ba0a67259f9cb18b0d7ea66c01314f0c66fe775e78ad4ec4db281b7e5",
  "specDigest": "03ee0936d4720db304211d4811704a29bb1bc06c5e3b1ba7b82f4c5ff12866c0",
  "tasksDigest": "41dc9e42301315d829632b207b614b1eb365e4e91e9fe272b1357411e813452b",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
