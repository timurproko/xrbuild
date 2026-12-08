# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- A publisher may declare an account and a prerequisite; discovery rejects incomplete ones and marks unready ones not configured.
- Plugin Settings shows Install with the Prerequisite chip, or the account row with Sign in or Sign out, run as panel jobs.
- The Publish tab uses a warning result block for a not-configured publisher and marks it in the Publisher dropdown.
- Plugin config choice fields load validated, capped options from the plugin and reload when a dependency changes.
- The Azure plugin is off by default and installs its command-line tool only through a fixed package manager command.
- Azure publishes, activates, deletes and unpublishes releases under an inventory lease with conditional commits.
- A failed Azure verification restores the previous release, and unsafe build files are refused before upload.
- The Azure plugin tests use only recorded tool output, a fake installer, a fake API and in-memory storage.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "azure-publisher",
  "sourcePr": 152,
  "archive": "openspec/changes/archive/2026-12-08-azure-publisher/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-08-azure-publisher/acceptance.md",
  "finalizedDate": "2026-12-08",
  "specBaseSha": "8116e6dbd6e379fdaf34fd1778abbb3f47b8c28e",
  "acceptanceScenarios": [
    "A publisher may declare an account and a prerequisite; discovery rejects incomplete ones and marks unready ones not configured.",
    "Plugin Settings shows Install with the Prerequisite chip, or the account row with Sign in or Sign out, run as panel jobs.",
    "The Publish tab uses a warning result block for a not-configured publisher and marks it in the Publisher dropdown.",
    "Plugin config choice fields load validated, capped options from the plugin and reload when a dependency changes.",
    "The Azure plugin is off by default and installs its command-line tool only through a fixed package manager command.",
    "Azure publishes, activates, deletes and unpublishes releases under an inventory lease with conditional commits.",
    "A failed Azure verification restores the previous release, and unsafe build files are refused before upload.",
    "The Azure plugin tests use only recorded tool output, a fake installer, a fake API and in-memory storage."
  ],
  "archiveDigest": "4cef061cde355b9bf9a92c4a8bc998cfc2f424591bfe179cd1dcdfd9299d2406",
  "specDigest": "3bb5aa5101beb35fbdad80f5ebadef74256a45f59ab27e28f914b238ac85f23b",
  "tasksDigest": "87ed5b10e5f96a609e2d73999fb3d7f10b12e19a29d767214003c074564465aa",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
