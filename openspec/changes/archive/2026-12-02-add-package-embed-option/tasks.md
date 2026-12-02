# Tasks

## 1. Build tab offers an Embed checkbox per platform, checked by default

- [x] 1.1 Add the Embed pill after the platform tabs on Build, saved as `plugins.<platform>.embed`; verify with UI tests for default, toggle and persistence.

## 2. Unembedded packages require a published app and say so before building

- [x] 2.1 Pass `project.embed` and a computed `launchUrl` to every packager; show "Publish the app first" and disable Build when needed; verify with pipeline and UI tests.

## 3. Desktop packages open the published address when not embedded

- [x] 3.1 Leave out `app/` and record `url` in `xrb-app.json`; make the host open it; verify with desktop-package tests and host-tests.

## 4. Headset Embed provides a WebView template, inventoried assets and an existing-key signing flow

- [x] 4.1 Add the embedded Android WebView template and generation path beside the published-app path, with asset inventory and existing-key signing flow covered by synthetic Headset plugin and pipeline tests.

Completion records the delivered implementation and synthetic coverage only, not a real Android build or device result. The person approved merging without those checks and owns the real signed APK build and connected-headset follow-up recorded in design.md under Known limits and person-owned follow-up.
