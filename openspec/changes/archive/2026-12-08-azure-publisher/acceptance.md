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
  "archiveDigest": "7758c84138304203ef23bddc0814c2c69a99ba0c4bc28e86b817d3fbd4d60a0c",
  "specDigest": "e1191e785915e41c7ff07b7e05677105451ebb1b7e2b7438891d13bca7151494",
  "tasksDigest": "87ed5b10e5f96a609e2d73999fb3d7f10b12e19a29d767214003c074564465aa",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
