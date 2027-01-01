## Context

The Embedded Headset package test checked Headset setup as its first preparation step and, when a row was missing, paused the run and showed Setup's rows in the test window. Other headset tests stopped mid-run with "Finish Headset Setup" when Android platform-tools were missing, and the XR Build Dev runtime was installed on the Quest from inside a running test.

## Decisions

- `prerequisitesFor(check, platform, part)` in the pc-checks engine names the groups a test needs: `headset-setup`, `adb` and `xr-build-dev`. The server turns them into rows from the same sources Headset setup and the headset badge read, so a tool reads the same everywhere.
- Installs reuse Headset setup's jobs and license rules: a row with a license installs only with the person's own tick, and the install's progress shows in the panel's job dialog. There is no action that installs several items in one press, so each row keeps its own Install.
- Start is refused while an item is not ready or an install runs. During a run the check asks the server whether its items are still ready where it used them, and a failure is checked again against the items, so a run whose item went missing ends with "… is no longer ready. See Prerequisites." rather than offering a retry.
- The packager's platform-tools row counts the Android SDK's `platform-tools/adb` when no separate platform-tools record exists, as the panel's adb lookup does. A recorded tool whose version differs from the pinned one is missing with `update: true`.
- The ring of the current dot is an outline with an offset, so it takes no layout space and no dot moves when the current part changes.

## Risks

- A workspace with a stale tool record now reads Update instead of Ready. The row says so and Update reinstalls only that item.
- A hand tracker that needs setup is known only once the app runs, so it still ends the run with the tracker's reason.
