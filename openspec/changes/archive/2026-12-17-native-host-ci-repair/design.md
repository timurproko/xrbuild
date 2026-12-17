## Context

MSVC rejects a single string literal longer than 16 380 single-byte characters (C2026); adjacent literals are
concatenated after that check, up to about 64 KB in total. `kDeliveredObserver` is one `R"app(...)app"` literal of
about 18.5 KB, evaluated by CEF in `delivered_input.cpp`.

The plugin catalog (`native/host/src/plugins.cpp`, shared by the provider worker) scans only `app_*.dll` since #143.
The provider-session CMake still sets `OUTPUT_NAME "xrb_session_test"` for its test input DLL.

## Goals / Non-Goals

**Goals:** compile the host with MSVC 14.44; make the eight hand-provider tests pass for their real reason so the
managed host build step runs again in "Host build and tests".

**Non-Goals:** restoring the legacy `xrb_*` scan; changing the observer's JavaScript; a PR-time native build lane;
fixing the known launcher swipe test.

## Decisions

- **Split, do not shrink or move the script.** Break the literal at line boundaries into a few adjacent
  `R"app(...)app"` pieces, each well under 16 380 bytes. The compiler concatenates them into the identical string,
  so the evaluated script is unchanged and no resource/loader plumbing is added. Alternative (load from an external
  resource file) adds packaging and allowlist work for no gain.
- **Rename the fixture, not the rule.** The spec requires the host to load only `app_*` plugins; the test DLL is a
  core-built plugin and must follow it. Re-adding `xrb_*` scanning would contradict #143 and the spec.

## Risks / Trade-offs

- A later edit can grow one piece past the limit again; the piece boundaries carry a short comment saying why, and
  the nightly host build catches it once it runs again.
- Prerequisite producer review comments mention `delivered_observer.h`; a layout-only edit changes no consumer,
  resource, pin or recipe. Implementation checks whether the producer fingerprint covers this header and records the
  review the same way earlier observer edits did.
