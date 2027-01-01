# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A stale hand tracker shows a Hand tracker row with Rebuild, and Play reads Rebuild Hand tracker first until it is rebuilt.
- The start refuses a test whose build became unready since the page read it, naming the row and its fix.
- Install and Rebuild in Prerequisites rows are as high as the Ready badges, and their right edges line up.
- The wrong app's notice sits below the App dropdown in Run, and Prerequisites holds only what to install, build, connect or free.
- Folded, Prerequisites reads X of Y Ready, then Busy, Disconnected or Asleep; Asleep does not hold Play, Disconnected does.
- The Packaging library install reads Installing (1/3) over Packaging library (headset), and desktop build tools read Installing alone.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "debug-test-build-prerequisites",
  "sourcePr": 889,
  "archive": "openspec/changes/archive/2027-01-01-debug-test-build-prerequisites/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-debug-test-build-prerequisites/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "4c2b9414408f990ebb1991e60b2218ffbefa3018",
  "acceptanceScenarios": [
    "A stale hand tracker shows a Hand tracker row with Rebuild, and Play reads Rebuild Hand tracker first until it is rebuilt.",
    "The start refuses a test whose build became unready since the page read it, naming the row and its fix.",
    "Install and Rebuild in Prerequisites rows are as high as the Ready badges, and their right edges line up.",
    "The wrong app's notice sits below the App dropdown in Run, and Prerequisites holds only what to install, build, connect or free.",
    "Folded, Prerequisites reads X of Y Ready, then Busy, Disconnected or Asleep; Asleep does not hold Play, Disconnected does.",
    "The Packaging library install reads Installing (1/3) over Packaging library (headset), and desktop build tools read Installing alone."
  ],
  "archiveDigest": "bcb96c71547209e5e4d3b87ac0ed18a2f94581bc989407f209e464af55079406",
  "specDigest": "b3a78a2f41bbb829d7837efdd0eea311d3bc0556ac0ff50aa418730d0eb681b6",
  "tasksDigest": "bc3f40fb162996cfab1fab8f2ee7eb9c6a9c83ee3cfd27cccc1d364e7ea52048",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
