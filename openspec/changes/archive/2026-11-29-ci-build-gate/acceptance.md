# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Desktop and Source ZIPs build for the template and embedded app on every pull request, including drafts.
- Both extracted Source ZIPs install frozen and build without an author checkout; Desktop scripts keep their original bytes.
- Declared fixture providers include their helper libraries and model assets while unselected files stay out of both targets.
- Both gate profiles refuse binary markers, author paths, injected files, missing payloads and unresolved imports without replacing existing output.
- A failed or skipped public build job blocks the ready-PR aggregate and failure reports retain staged paths and reasons.
- The fixture runs in about one minute locally with an estimated two to three added Windows runner minutes per CI run.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "ci-build-gate",
  "sourcePr": 83,
  "archive": "openspec/changes/archive/2026-11-29-ci-build-gate/",
  "acceptanceManifest": "openspec/changes/archive/2026-11-29-ci-build-gate/acceptance.md",
  "finalizedDate": "2026-11-29",
  "specBaseSha": "64ce8b8e6e0a7ff3374738fc3b332641873ab29d",
  "acceptanceScenarios": [
    "Desktop and Source ZIPs build for the template and embedded app on every pull request, including drafts.",
    "Both extracted Source ZIPs install frozen and build without an author checkout; Desktop scripts keep their original bytes.",
    "Declared fixture providers include their helper libraries and model assets while unselected files stay out of both targets.",
    "Both gate profiles refuse binary markers, author paths, injected files, missing payloads and unresolved imports without replacing existing output.",
    "A failed or skipped public build job blocks the ready-PR aggregate and failure reports retain staged paths and reasons.",
    "The fixture runs in about one minute locally with an estimated two to three added Windows runner minutes per CI run."
  ],
  "archiveDigest": "29d825b308f74cc5d07a91e7fb079f19a7fbfbcd632550ba211c71bd80360320",
  "specDigest": "7b0f96758413ea4ad5a27331722b734d1e8c77bac57229f43c4f0f19210785c8",
  "tasksDigest": "0756936c88048dcc726675c6d6bdb28fe875ad04b4339e899722d9f6f29ec0f9",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
