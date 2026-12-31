# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Photos and Hands takes appear together in one Recordings drawer, newest first, with platform and format filters.
- New photos and takes are stored in the user folder while older workspace screenshots and takes still show unmoved.
- Opening a Hands take plays its skeleton locally and sends nothing to a running app until Replay is chosen.
- The capture slot takes a photo on press and arms Hands from its context menu.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "unify-recordings",
  "sourcePr": 736,
  "archive": "openspec/changes/archive/2026-12-31-unify-recordings/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-unify-recordings/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "5874d200b13d1d134a36b3485b8180dfe589fb1f",
  "acceptanceScenarios": [
    "Photos and Hands takes appear together in one Recordings drawer, newest first, with platform and format filters.",
    "New photos and takes are stored in the user folder while older workspace screenshots and takes still show unmoved.",
    "Opening a Hands take plays its skeleton locally and sends nothing to a running app until Replay is chosen.",
    "The capture slot takes a photo on press and arms Hands from its context menu."
  ],
  "archiveDigest": "abd1970686a2fd2da8f9b1f9ebeb9e40afdbf33d89110e874057220c3efb8cca",
  "specDigest": "1c83061c63f2bf25e856894631ca73458622763dd45333d4e261dfb04988e838",
  "tasksDigest": "b9efb632e66eefdad7eb07153c1d9616cb5bcccdaad1b65e973f49da761ed2cf",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
