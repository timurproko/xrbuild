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
- Embedded: a minimal Android project template in the Headset plugin. One activity hosts a WebView; the built app is
  served from the APK's assets through `WebViewAssetLoader` at `https://appassets.androidplatform.net/`, so it runs
  from a secure origin offline. Built with the installed JDK, Android SDK and Gradle (offline cache), signed with the
  same per-app key.

## Risks

- WebXR inside an Android WebView depends on the headset's system WebView; it must be verified on a real device before
  embedded becomes the Headset default in practice.
- Embedded Headset packages are larger (the whole built app is inside the APK).
