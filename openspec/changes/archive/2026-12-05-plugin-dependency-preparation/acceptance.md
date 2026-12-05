# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Build and source export check every dependency projected by a used plugin's included payloads against deps.lock.json before resolving.
- A missing dependency without a preparation export stops Build before resolution, naming the dependency, its plugin and the reason.
- A plugin exporting delivery-dependency-setup prepares a missing or different dependency in the same Build job, which then continues.
- Prepared files that do not match their pins fail Build naming the first missing or different file, before anything is staged.
- Unused plugins and dependencies of excluded delivery nodes are neither checked nor prepared.
- Concurrent Builds share one preparation per dependency destination.
- checkPluginDependency returns ready or needed with a reason, for reuse as a preparation list entry.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "plugin-dependency-preparation",
  "sourcePr": 132,
  "archive": "openspec/changes/archive/2026-12-05-plugin-dependency-preparation/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-05-plugin-dependency-preparation/acceptance.md",
  "finalizedDate": "2026-12-05",
  "specBaseSha": "882f8c6f8e97dacce465fbf3bc8d5f334407b6e9",
  "acceptanceScenarios": [
    "Build and source export check every dependency projected by a used plugin's included payloads against deps.lock.json before resolving.",
    "A missing dependency without a preparation export stops Build before resolution, naming the dependency, its plugin and the reason.",
    "A plugin exporting delivery-dependency-setup prepares a missing or different dependency in the same Build job, which then continues.",
    "Prepared files that do not match their pins fail Build naming the first missing or different file, before anything is staged.",
    "Unused plugins and dependencies of excluded delivery nodes are neither checked nor prepared.",
    "Concurrent Builds share one preparation per dependency destination.",
    "checkPluginDependency returns ready or needed with a reason, for reuse as a preparation list entry."
  ],
  "archiveDigest": "83d2dd7f54cfbf713bb422aa2da47228b70dd92999b0d585aac50cb25ae1358e",
  "specDigest": "8831f078553d2aafd2748c13056b0b1b370b917cd92983092a4f2ced8d79a325",
  "tasksDigest": "4a3bf5e89abeb97045ae285ce37a29d0a8fe5314ad9db82cf81a017b6ac32426",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
