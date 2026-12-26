# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- While plugin services reload, the card keeps every platform, Embedded, the package title and version, the Builds list and the Publish tab.
- Build and Publish are disabled and say Refreshing until the services return, then work again without a page reload.
- While a rebuild is pending, Publish and Build stay drawn and their actions say they are available after the rebuild; a page opened meanwhile shows the same card this browser showed before.
- Headset Build without a live publication shows its sentence in a yellow warning row with no button, and Headset Run shows grey Disconnected or green Connected with a WiFi checkbox on the right that chooses the connection.
- The Design section's left panel shows Components and Samples tabs with search behind an icon, Tokens as the first group and names at their heading's left edge.
- A Design page starts at its title and holds Variants, Tokens and Usage as tabs of one card, leaving out a tab it has nothing for.
- With a provider ready the AI tab shows no note; with none ready it is one Not configured row whose small Configure button opens Plugins with the Agents plugin selected; read while plugin services are away, it keeps its controls and the providers it knew.
- The More menu shows a separator line between the last tab checkbox and Rebuild all.
- While the Loading card shows, the page shows no scrollbar.
- On the Widgets tab, the space above and below a group heading equals that of a section heading in the Apps sidebar.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "keep-app-card-while-services-reload",
  "sourcePr": 560,
  "archive": "openspec/changes/archive/2026-12-25-keep-app-card-while-services-reload/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-keep-app-card-while-services-reload/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "a87979e3a45c7b53054d3fe9de846c91480342a8",
  "acceptanceScenarios": [
    "While plugin services reload, the card keeps every platform, Embedded, the package title and version, the Builds list and the Publish tab.",
    "Build and Publish are disabled and say Refreshing until the services return, then work again without a page reload.",
    "While a rebuild is pending, Publish and Build stay drawn and their actions say they are available after the rebuild; a page opened meanwhile shows the same card this browser showed before.",
    "Headset Build without a live publication shows its sentence in a yellow warning row with no button, and Headset Run shows grey Disconnected or green Connected with a WiFi checkbox on the right that chooses the connection.",
    "The Design section's left panel shows Components and Samples tabs with search behind an icon, Tokens as the first group and names at their heading's left edge.",
    "A Design page starts at its title and holds Variants, Tokens and Usage as tabs of one card, leaving out a tab it has nothing for.",
    "With a provider ready the AI tab shows no note; with none ready it is one Not configured row whose small Configure button opens Plugins with the Agents plugin selected; read while plugin services are away, it keeps its controls and the providers it knew.",
    "The More menu shows a separator line between the last tab checkbox and Rebuild all.",
    "While the Loading card shows, the page shows no scrollbar.",
    "On the Widgets tab, the space above and below a group heading equals that of a section heading in the Apps sidebar."
  ],
  "archiveDigest": "1f0cf05d2c4943b97fab75771cb359b7ff28e502a9f431c00943ecea6f931ea5",
  "specDigest": "b2d8c73adfbd47fd3e5e5fb391d1fb5011e89d6fe0d6ff8c3ef66c9703ea1a79",
  "tasksDigest": "97638f1024e0918902af150689caf3441d14557f5b68baac9887ced2bed22c08",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
