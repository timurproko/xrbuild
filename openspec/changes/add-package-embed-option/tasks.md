# Tasks

## 1. Build tab offers an Embed checkbox per platform, checked by default

- [x] 1.1 Add the Embed pill after the platform tabs on Build, saved as `plugins.<platform>.embed`; verify with UI tests for default, toggle and persistence.

## 2. Unembedded packages require a published app and say so before building

- [x] 2.1 Pass `project.embed` and a computed `launchUrl` to every packager; show "Publish the app first" and disable Build when needed; verify with pipeline and UI tests.

## 3. Desktop packages open the published address when not embedded

- [x] 3.1 Leave out `app/` and record `url` in `xrb-app.json`; make the host open it; verify with desktop-package tests and host-tests.

## 4. Headset packages embed the built app in a WebView app when Embed is checked

- [ ] 4.1 Add the embedded Android template, asset serving and build path beside today's published app; verify with Headset plugin tests and one real build.

Implementation and synthetic pipeline/signing tests are written and passing. The required real Android build remains unverified: this task has no explicitly provisioned JDK, Android SDK, Gradle cache or existing signing identity. No tools/licenses/keys were adopted implicitly. Real-headset WebXR also remains unverified. Keep this task and the last PR outcome open until the real-build requirement is satisfied.
