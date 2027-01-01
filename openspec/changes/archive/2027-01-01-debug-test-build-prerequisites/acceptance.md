# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A stale hand tracker shows a Hand tracker row with Rebuild, and Play reads Rebuild Hand tracker first until it is rebuilt.
- The start refuses a test whose build became unready since the page read it, naming the row and its fix.
- Install and Rebuild in Prerequisites rows are as high as the Ready badges, and their right edges line up.
- The wrong app's notice sits below the App dropdown in Run, and Prerequisites holds only what to install, build, connect or free.
- Folded, Prerequisites reads X of Y Ready, then Busy, Disconnected or Asleep; Asleep does not hold Play, Disconnected does.
- The Packaging library install reads Installing (1/3) over Packaging library (headset), and desktop build tools read Installing alone.
- A cancelled package build, Rebuild, Update, Run or install reads Cancelled in its window and pop-up, never a success title.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "debug-test-build-prerequisites",
  "sourcePr": 889,
  "archive": "openspec/changes/archive/2027-01-01-debug-test-build-prerequisites/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-debug-test-build-prerequisites/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "0e84416143b93ac0c7fe56634055d42ecd9fbfa3",
  "acceptanceScenarios": [
    "A stale hand tracker shows a Hand tracker row with Rebuild, and Play reads Rebuild Hand tracker first until it is rebuilt.",
    "The start refuses a test whose build became unready since the page read it, naming the row and its fix.",
    "Install and Rebuild in Prerequisites rows are as high as the Ready badges, and their right edges line up.",
    "The wrong app's notice sits below the App dropdown in Run, and Prerequisites holds only what to install, build, connect or free.",
    "Folded, Prerequisites reads X of Y Ready, then Busy, Disconnected or Asleep; Asleep does not hold Play, Disconnected does.",
    "The Packaging library install reads Installing (1/3) over Packaging library (headset), and desktop build tools read Installing alone.",
    "A cancelled package build, Rebuild, Update, Run or install reads Cancelled in its window and pop-up, never a success title."
  ],
  "archiveDigest": "87cce4f8fbda9059d4871530ce251c7cde07517b8d532cdd65d98907030ed47a",
  "specDigest": "6cc5c53fcc15d4b8a06e237c5b37ebce8ac49361dfb38460649e70bc20e68ce0",
  "tasksDigest": "48305d9729bd433a44c1c6ae44448dbdd8daf468ea14791eabfffc26684b9cce",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
