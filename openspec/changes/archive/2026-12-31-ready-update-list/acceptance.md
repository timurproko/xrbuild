# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Update appears in the status bar only after the panel has read the list it opens, for a Core or a workspace change, fetching only origin's default branch into its tracking ref.
- Clicking Update opens the list at once with no checking step, even while origin is slow, right after start and after a reload, under "Checked origin" and the age of the read.
- The open list refreshes quietly from origin, a refresh that fails leaves the list as it was, and closing it mid-refresh leaves no error in the panel log.
- A newer commit found while Update shows keeps the current offer and list until its own list is read, and is offered then.
- After an Update, an offer for a checkout it did not bring up to date shows again only once its list is read again.
- A failed early read keeps Update hidden with no notice and is retried after 30 seconds, doubling up to five minutes.
- Update opened with no list read, from a maintenance link, still shows the checking step first.
- Update still applies exactly the commits of the list shown and fetches again before applying them; its button has no tooltip.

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
    "Update appears in the status bar only after the panel has read the list it opens, for a Core or a workspace change, fetching only origin's default branch into its tracking ref.",
    "Clicking Update opens the list at once with no checking step, even while origin is slow, right after start and after a reload, under \"Checked origin\" and the age of the read.",
    "The open list refreshes quietly from origin, a refresh that fails leaves the list as it was, and closing it mid-refresh leaves no error in the panel log.",
    "A newer commit found while Update shows keeps the current offer and list until its own list is read, and is offered then.",
    "After an Update, an offer for a checkout it did not bring up to date shows again only once its list is read again.",
    "A failed early read keeps Update hidden with no notice and is retried after 30 seconds, doubling up to five minutes.",
    "Update opened with no list read, from a maintenance link, still shows the checking step first.",
    "Update still applies exactly the commits of the list shown and fetches again before applying them; its button has no tooltip."
  ],
  "archiveDigest": "85a631f0f63dd32b65ba6147ad360142380bba85735047b0f075812a818c711e",
  "specDigest": "e16fe9102a1135b19d5ee8ad073e2876bfe461ae3fd59ec94bf744f81d07c5d1",
  "tasksDigest": "551c170de9ee0cdad72f123151c48d99a0d8cd256917616d4451562303375f8b",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
