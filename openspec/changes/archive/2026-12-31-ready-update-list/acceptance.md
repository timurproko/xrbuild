# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Update appears in the status bar only after the panel has read the list it opens, for a Core or a workspace change, fetching only origin's default branch into its tracking ref.
- Clicking Update opens the list at once with no checking step, even while origin is slow, right after start and after a reload, under "Checked origin" and the age of the read.
- The open list refreshes quietly from origin, a refresh that fails leaves the list as it was, and closing it mid-refresh leaves no error in the panel log.
- A newer commit found while Update shows keeps the current offer and list until its own list is read, and is offered then.
- After an Update that moved a checkout, an offer for a checkout it did not bring up to date shows again only once its list is read again; after one that moved nothing, Update stays and opens its list at once.
- The conflict dialog's replan never runs while a background list read fetches origin.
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
    "After an Update that moved a checkout, an offer for a checkout it did not bring up to date shows again only once its list is read again; after one that moved nothing, Update stays and opens its list at once.",
    "The conflict dialog's replan never runs while a background list read fetches origin.",
    "A failed early read keeps Update hidden with no notice and is retried after 30 seconds, doubling up to five minutes.",
    "Update opened with no list read, from a maintenance link, still shows the checking step first.",
    "Update still applies exactly the commits of the list shown and fetches again before applying them; its button has no tooltip."
  ],
  "archiveDigest": "4950fbf5cdd5f0abee14735c679022e439ccb48c6bf690a5e16c4836464f0fc8",
  "specDigest": "01731273bdcc2cfbf0a17475f5618407dd7703625b200366837e1b12cadd2060",
  "tasksDigest": "09365ba9421f7f084392394044ba78c9324befde906dfdf4b75e321366fec0fe",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
