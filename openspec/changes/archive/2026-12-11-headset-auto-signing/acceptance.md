# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- A first local headset Build silently creates an absent per-app identity and continues without prompts, new buttons, dialogs, toasts or extra user steps.
- The existing signing checklist row simply shows Ready for absence; only the existing build log adds creation and backup-location lines.
- Complete identities remain unchanged; partial, mismatched, unsafe or interrupted signing state stops before staging with preservation guidance.
- Generation, private-key verification and actual APK signing keep passwords off process arguments, environment and logs through private input transport.
- Signing storage stays outside ordinary Git staging, package/source payloads and development snapshot reads, including temporary generations and canonical aliases.
- Local-development backup and lost-key guidance is documented; secure import UI and store/release signing remain separate follow-ups.
- An isolated development panel from this checkout runs on port 5194 with ready headset prerequisites and no copied signing identity.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "headset-auto-signing",
  "sourcePr": 188,
  "archive": "openspec/changes/archive/2026-12-11-headset-auto-signing/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-11-headset-auto-signing/acceptance.md",
  "finalizedDate": "2026-12-11",
  "specBaseSha": "85742164d67caa116c670686a840e0e82c96f668",
  "acceptanceScenarios": [
    "A first local headset Build silently creates an absent per-app identity and continues without prompts, new buttons, dialogs, toasts or extra user steps.",
    "The existing signing checklist row simply shows Ready for absence; only the existing build log adds creation and backup-location lines.",
    "Complete identities remain unchanged; partial, mismatched, unsafe or interrupted signing state stops before staging with preservation guidance.",
    "Generation, private-key verification and actual APK signing keep passwords off process arguments, environment and logs through private input transport.",
    "Signing storage stays outside ordinary Git staging, package/source payloads and development snapshot reads, including temporary generations and canonical aliases.",
    "Local-development backup and lost-key guidance is documented; secure import UI and store/release signing remain separate follow-ups.",
    "An isolated development panel from this checkout runs on port 5194 with ready headset prerequisites and no copied signing identity."
  ],
  "archiveDigest": "e0a70bc2fa616cb622801a8f72246d2425282397d6d6cd82738d9465c4e61201",
  "specDigest": "f5ced813ea478761ec8551b060e0b8e7d1ce61b2e96d8138b76dd4f66847b9fe",
  "tasksDigest": "b74a12f8d87f9a38126b4661dab3f1298a9c2f1753648baeb4ebebf621747e0e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
