# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- In the Quest connection test's Wi-Fi step, the dialog reads Running and Step 2 of 3 under the title, and the dots show the first part done and the second current, with "Part 2 of 4" for a screen reader.
- Next and Stop test match an answer button's size, font and padding.
- A long step name such as "Anti-aliasing and Render scale while running" wraps without overlapping the buttons or overflowing the header at 360 and 900 pixels wide.
- A step with one substep and the preparation view show no dots.
- Each test's real sequence, run with stand-in answers, reaches its substeps in list order; the row never grows or moves back, and a relaunch turns back only the substeps it runs again.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "debug-test-step-dots",
  "sourcePr": 802,
  "archive": "openspec/changes/archive/2027-01-01-debug-test-step-dots/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-debug-test-step-dots/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "522c3fa24b33b4e433acb78af64c7c991f087f3b",
  "acceptanceScenarios": [
    "In the Quest connection test's Wi-Fi step, the dialog reads Running and Step 2 of 3 under the title, and the dots show the first part done and the second current, with \"Part 2 of 4\" for a screen reader.",
    "Next and Stop test match an answer button's size, font and padding.",
    "A long step name such as \"Anti-aliasing and Render scale while running\" wraps without overlapping the buttons or overflowing the header at 360 and 900 pixels wide.",
    "A step with one substep and the preparation view show no dots.",
    "Each test's real sequence, run with stand-in answers, reaches its substeps in list order; the row never grows or moves back, and a relaunch turns back only the substeps it runs again."
  ],
  "archiveDigest": "9c1600a47a50d7fd30c3a9cb233a91721c4a98bac8d1bdc8288bad42890c52e4",
  "specDigest": "121c2626eb423a1442a19bbc92ef6583fcc9777ed5dfc6771963ba84ba5cbdbc",
  "tasksDigest": "d396d25e3fdc39871b4fbb18a2774a764a14606a563d62f4af578147bcc5d567",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
