# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Onboarding still checks three routes across eight workspace states, with its no-write assertions and 60-second deadline.
- Publication checks the versioned preview after restart, and console checks the mounted drawer and workspace geometry.
- The embedded Launcher check asserts its first-mount render, icon color and absence of launch or destination requests.
- The empty-capability workflow browser check uses an isolated core to exclude the bundled publisher and declares its two intentional runtime reads.
- After a failed Rebuild, Retry starts another build and waits until Connect is visible and enabled without a stale availability toast.
- The Design Gallery setup preview waits for its next document root before completing its readiness check.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "repair-control-panel-test-fixtures",
  "sourcePr": 305,
  "archive": "openspec/changes/archive/2026-12-20-repair-control-panel-test-fixtures/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-20-repair-control-panel-test-fixtures/acceptance.md",
  "finalizedDate": "2026-12-20",
  "specBaseSha": "846840619b6f83ebcbc11a45f18e2aa9b35e9309",
  "acceptanceScenarios": [
    "Onboarding still checks three routes across eight workspace states, with its no-write assertions and 60-second deadline.",
    "Publication checks the versioned preview after restart, and console checks the mounted drawer and workspace geometry.",
    "The embedded Launcher check asserts its first-mount render, icon color and absence of launch or destination requests.",
    "The empty-capability workflow browser check uses an isolated core to exclude the bundled publisher and declares its two intentional runtime reads.",
    "After a failed Rebuild, Retry starts another build and waits until Connect is visible and enabled without a stale availability toast.",
    "The Design Gallery setup preview waits for its next document root before completing its readiness check."
  ],
  "archiveDigest": "b9997e5be6fd4a7316c66f59da8fb358af9b582bf0d7ff0a24646b73a9a77d0b",
  "specDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "tasksDigest": "d08860d67451b00954ac1c5257da66afb0c0557cc72f982d8e9302286bb1001c",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
