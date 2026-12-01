# Embed option for Desktop, Station and Headset packages

## Why

A package either contains the built app or opens its published address, and today that choice is fixed per platform:
Desktop and Station always embed, Headset always opens the published address. Teams need both modes on every platform:
embedded for offline kiosks and demos, published for apps that must always show the live release.

## What changes

- The Build tab shows an **Embed** checkbox right after the platform tabs, saved per app and platform. It is checked by
  default on every platform.
- **Embed checked:** the package contains the built app and runs it locally; no publishing is needed.
- **Embed unchecked:** the package opens the app's published address. Until the app is published, the Build tab says
  "Publish the app first" and Build is disabled, before any build runs.
- Desktop and Station packages that are not embedded leave out the built app and record the address; the desktop host
  opens a recorded address instead of a local app.
- Headset gains an embedded mode: an Android app that serves the built app from inside the APK through a WebView.
  Unembedded Headset packages keep today's published-address app.

## Impact

Control panel Build tab, package pipeline options, desktop package and host start-up, the Headset plugin (new embedded
Android template), and the private Station plugin (separate pull request in the private workspace).
