# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Display shows a labelled Color swatch below Output for Headset VR, and MR hides it.
- A picked Color draws in both eyes and the headset photo, and the swatch keeps the confirmed Color until a drawn frame confirms the pick.
- An unconfirmed pick warns at its original deadline, including after the panel reloads, and is never saved.
- The Color is saved and stamped into Build; Apply restores the preset's Color and Reset to defaults clears the override; an app saved with HDR opens as Color.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "headset-vr-environment",
  "sourcePr": 917,
  "archive": "openspec/changes/archive/2027-01-01-headset-vr-environment/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-headset-vr-environment/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "5b9ea6d3941b87d070292cb1a840d70459cea017",
  "acceptanceScenarios": [
    "Display shows a labelled Color swatch below Output for Headset VR, and MR hides it.",
    "A picked Color draws in both eyes and the headset photo, and the swatch keeps the confirmed Color until a drawn frame confirms the pick.",
    "An unconfirmed pick warns at its original deadline, including after the panel reloads, and is never saved.",
    "The Color is saved and stamped into Build; Apply restores the preset's Color and Reset to defaults clears the override; an app saved with HDR opens as Color."
  ],
  "archiveDigest": "56145aba9bd0de68ee9c1fe821fbc407a5bab7839734855fea41a7a97e25a7c2",
  "specDigest": "9f74461e22c362d6d13280c71390f3eba49bb8ce488991e4fad53970d100e3f2",
  "tasksDigest": "a66e0a0d54cc46afd75c378fc214ccba4e511a96a857bdb7e6ba42260b955756",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": [
    "Unobserved, accepted: a live Run, Stop and Build lock on a real headset page.",
    "Unobserved, accepted: verified APK and served-publication delivery of the Color."
  ]
}
```
