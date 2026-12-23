# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- `pnpm panel:dev:clean` never creates `.xrb/maintenance` with inherited access, below a second NTFS drive's root or anywhere else; its migration receipt lands in `.xrb/state`.
- Export source with a ledger folder every signed-in user can modify finishes without the not private local state warning.
- The open folder keeps its contents under a not-private name, no item in it is run, and the new ledger folder is open only to the current user.
- A privacy check that cannot run, or a link in place of the folder, is still refused and nothing moves.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "ledger-folder-stays-private",
  "sourcePr": 444,
  "archive": "openspec/changes/archive/2026-12-23-ledger-folder-stays-private/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-ledger-folder-stays-private/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "7c36a9843e0e41044404e725023e932eb68f6ca0",
  "acceptanceScenarios": [
    "`pnpm panel:dev:clean` never creates `.xrb/maintenance` with inherited access, below a second NTFS drive's root or anywhere else; its migration receipt lands in `.xrb/state`.",
    "Export source with a ledger folder every signed-in user can modify finishes without the not private local state warning.",
    "The open folder keeps its contents under a not-private name, no item in it is run, and the new ledger folder is open only to the current user.",
    "A privacy check that cannot run, or a link in place of the folder, is still refused and nothing moves."
  ],
  "archiveDigest": "24c843583d6f29d49be42a8b6d0944fb5c171bac4acc56724ac16f572f2d63a2",
  "specDigest": "80330f4dc47aa2f417840ef8ea56821bfb2d5d1d8c105ccbd5e6727660784749",
  "tasksDigest": "5f0952a46943a5411cefa5f787228e30ab17f060334a3399ce1467da0ccf07af",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
