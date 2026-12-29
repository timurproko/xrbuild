## Why

Headset packages need an offline embedded mode alongside the existing published launcher, matching the Desktop choice without requiring publication.

## What changes

- Offer Embedded on Headset, enabled by default, while keeping published packages available.
- Include the verified built app in embedded APKs and serve it to Meta's immersive browser on localhost.
- Show a Publish notice on every package platform only when the selected mode needs an unpublished page.
- Provide a repeatable post-merge Quest package check.

## Capabilities

### Modified capabilities
- `platform-targets`: Describe selectable embedded and published Headset packages and the publication guard.

## Impact

Headset package generation, the Build panel, headset setup documentation, package tests and the PC checks tool change. Existing published packages continue to use their canonical HTTPS page.
