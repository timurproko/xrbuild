# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- A release published as 0.1.1 and opened from its public address in a plain browser gives `getAppVersion()` 0.1.1 while `getHostInfo()` stays null.
- Activating an older retained release serves that release's page, which reports its own version.
- Inside the native host `getAppVersion()` returns the host info's `appVersion` and ignores any stamp; hosted behaviour is unchanged.
- A legacy publisher receives the page without a stamp, and a missing or invalid stamp gives no version.
- The bundled Localhost and Azure publishers retain the stamped page bytes the panel stages for each versioned publish.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "published-app-version",
  "sourcePr": 157,
  "archive": "openspec/changes/archive/2026-12-09-published-app-version/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-09-published-app-version/acceptance.md",
  "finalizedDate": "2026-12-09",
  "specBaseSha": "f376c20beb8824f1ee5f9b4da14a86d251e2cfc9",
  "acceptanceScenarios": [
    "A release published as 0.1.1 and opened from its public address in a plain browser gives `getAppVersion()` 0.1.1 while `getHostInfo()` stays null.",
    "Activating an older retained release serves that release's page, which reports its own version.",
    "Inside the native host `getAppVersion()` returns the host info's `appVersion` and ignores any stamp; hosted behaviour is unchanged.",
    "A legacy publisher receives the page without a stamp, and a missing or invalid stamp gives no version.",
    "The bundled Localhost and Azure publishers retain the stamped page bytes the panel stages for each versioned publish."
  ],
  "archiveDigest": "ab236aa130728163ce3037b86d9057195bccaea9c4356c6872fbcc5ea5164b51",
  "specDigest": "e3bb58f54d8418df2771b3dda4e9f0cbfa8e3f01a3560c7acf0ae581d07a4c4f",
  "tasksDigest": "9ce3583ed6ccb5521d9340a01903de5d11897b4287a8454f868e2f678b0e8849",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
