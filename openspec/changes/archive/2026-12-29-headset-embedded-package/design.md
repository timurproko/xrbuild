## Context

The published Headset launcher uses Meta's Android Browser Helper and opens the canonical HTTPS page in its immersive browser. Desktop packages already offer an Embedded choice. A plain Android WebView does not provide the required immersive hand-tracking path.

## Decisions

- Headset uses the same per-platform Embedded choice as Desktop, enabled when no choice is saved. Published mode retains the canonical HTTPS route and existing signing identity.
- An embedded APK contains the verified built app under `assets/app` and the verified source archive. The delivered APK's asset bytes are checked against the staged inventories.
- A foreground service serves only the app assets and its package association on `127.0.0.1`. Its fixed port derives from the package ID, preserving the origin across updates. Requests check Host, method and path, and support byte ranges.
- The association contains the package ID and its signing certificate fingerprint. Meta's helper opens the localhost page with the XR-entry query; cleartext is allowed for localhost only. A special-use service keeps the server running for the browser task without a notification permission prompt.
- The panel keeps Publish available for Headset and offers a Publish notice only for an unpublished app whose package opens a published page. Embedded input and app settings take effect after rebuilding; published settings take effect after re-publishing.

## Risks

The embedded service and localhost association have not been proven on a Quest. The separately scheduled headset check covers launcher entry, a ten-minute fetch and reopening with Wi-Fi off after merge. A fixed per-package port may collide with another process, in which case launch must stop rather than open an unrelated server.
