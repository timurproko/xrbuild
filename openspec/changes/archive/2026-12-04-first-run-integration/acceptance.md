# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Native parsing enforces bounded help metadata and conservatively refuses malformed or unsupported host forms.
- External help accepts no renderer target and retains browser, frame, process and session ownership checks.
- Declarations without help remain unchanged and do not load help-specific system support.
- Uncommon host forms can be refused conservatively; native acceptance does not bypass shared URL restrictions.
- Help activation never navigates the host window or creates a host popup, including when opening fails.
- Shared UI, picker and cancellation behavior and production package admission remain unchanged in this slice.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "first-run-integration",
  "sourcePr": 124,
  "archive": "openspec/changes/archive/2026-12-04-first-run-integration/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-04-first-run-integration/acceptance.md",
  "finalizedDate": "2026-12-04",
  "specBaseSha": "8292efe915d52f760b19e31002f9106bf453e13d",
  "acceptanceScenarios": [
    "Native parsing enforces bounded help metadata and conservatively refuses malformed or unsupported host forms.",
    "External help accepts no renderer target and retains browser, frame, process and session ownership checks.",
    "Declarations without help remain unchanged and do not load help-specific system support.",
    "Uncommon host forms can be refused conservatively; native acceptance does not bypass shared URL restrictions.",
    "Help activation never navigates the host window or creates a host popup, including when opening fails.",
    "Shared UI, picker and cancellation behavior and production package admission remain unchanged in this slice."
  ],
  "archiveDigest": "570ed1cc6e81d6f6497c610149b9ca0dbefaba8bea5c5a2add46dff019af2ffa",
  "specDigest": "f88c1cc61382fa2d1991d8daa677b3df71b7174185c1096eff38fbb5d71da94f",
  "tasksDigest": "f8d1f0ea5a6cf7a47965664f50fe9428233e4e920cadbd215b23a28673cbf9ed",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
