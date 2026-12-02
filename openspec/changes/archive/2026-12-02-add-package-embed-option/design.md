# Design

## Setting

`plugins.<platform>.embed` in the app manifest, stored as the string `"false"` when unchecked and absent when checked, so
existing apps keep today's default and identity handling (string values only) is unchanged. The panel passes a boolean
`project.embed` to every packager through the pipeline's frozen project object.

## Published address

The panel computes `launchUrl` for every platform when `embed` is false, from the selected publisher and slug, as it
does for Headset today. A missing publisher or an unpublished app is reported on the Build tab before a job starts,
with one message for all three platforms.

## Desktop

- Embedded: unchanged (`app/` in the package, served from `https://app.local/`).
- Published: no `app/`; `xrb-app.json` gains `"url": "<launchUrl>"`. The host already accepts `--url`; start-up reads
  the same value from `xrb-app.json` when no command-line URL or app folder is given. Needs a host rebuild.

## Station (private workspace)

Same as Desktop: its package reuses the host and `xrb-app.json`. Delivered as a separate pull request in `.xrbuild`.

## Headset

- Published: today's Trusted Web Activity built by the packaging library.
- Embedded: a minimal Android project template and generation path in the Headset plugin. The generated activity
  configures a WebView and `WebViewAssetLoader` at `https://appassets.androidplatform.net/app/`. The build path stages
  the inventoried app assets, invokes the configured JDK/Android SDK/Gradle offline toolchain and routes signing
  through the existing per-app identity. Template generation, exact asset inventories and that signing flow have
  synthetic test coverage; no real signed APK or device execution was verified here.

## Risks

- WebXR inside an Android WebView depends on the headset's system WebView; device compatibility remains unknown.
- Embedded Headset packages can be larger because their payload includes the whole built app.

## Known limits and person-owned follow-up

The person explicitly approved merging this implementation without a real Android build or device test. The delivered
Headset scope is the embedded WebView template/generation, asset inventory and existing-key signing path covered by
synthetic tests. The default remains Embed checked; this is not a claim that the target headset supports immersive WebXR.

After updating the machine connected to the headset, the person owns these follow-up checks separately from this PR:

- Build a real signed embedded APK with the already provisioned JDK, Android SDK, Gradle cache and existing per-app
  signing identity; confirm the delivered APK contains the intended assets.
- Install and open that APK on the headset and check WebView rendering and the secure-origin app load.
- Check immersive WebXR entry, hands and controllers against that headset's system WebView/runtime.
- Check an offline launch without the published site or network access.

All of these real-build and on-headset results are unverified. Synthetic generation, ZIP inventory and signing-flow
tests do not establish Android compilation, real-key signing, WebView execution, WebXR/input compatibility or offline
runtime behavior. No tools, licenses or signing identities were implicitly installed, accepted or adopted.
