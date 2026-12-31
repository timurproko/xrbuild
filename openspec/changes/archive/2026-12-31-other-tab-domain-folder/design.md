## Context

The Domain field's hint shows `%LOCALAPPDATA%\..\LocalLow\<domain>\<package ID>`, or `%LOCALAPPDATA%\Apps\<package ID>`
without a Domain. The native host resolves the LocalAppDataLow or LocalAppData known folder directly and makes the
package folder, with an ownership marker, on its first start.

## Goals / Non-Goals

Open the folder the hint names with one click from the Domain field. Rename only the tab's label. No change to where
packages keep data, to saved settings, or to the tab order.

## Decisions

- Keep the section key `main`: tab orders, Run values (`values.main.domain`) and presets already hold it, so renaming
  only the title needs no migration.
- The panel resolves the known folder with the same Windows call the installed-package check uses, in the environment
  of the package's normal launch, so a development panel opens the real profile's folder rather than its sandbox home.
  Each known folder is read once per panel process.
- The route checks the Domain and package ID with the package storage rules before building a path, so it can only
  open a folder under the two known folders.
- A missing folder is never created: the host owns making it. The panel opens the nearest existing parent and a notice
  names both.
- The button is the shared text field's trailing action, as the API key field draws its show button; the field then
  labels its input by id because a label wraps one control.
- At a fractional display scale the browser draws a 1px border as one whole screen pixel, so inputs and dropdowns,
  whose height comes from their text line, padding and border, end up a fraction of a pixel shorter than
  `--ds-select-h`. Segmented tabs in a labeled field were held to that token and stood taller. They are now built the
  same way as inputs, so the two snap alike. The box beside the Platform tabs, which centres the package mode pill on
  them, takes its height from a zero-width strut built the same way, for the same reason. Raising every input and
  dropdown to the token instead would reach every input in the panel, many with heights of their own.

## Risks / Trade-offs

- Resolving a known folder starts PowerShell, so the first press takes about a second; later presses reuse it.
- Restart's status item sets `idleRuns: true`, so the status bar leaves it enabled when nothing needs it, with the idle
  hover text Restart the panel. Update keeps `idleRuns: false`.
- The console exposes `appStarted` beside `appRunning`: true only once the run is in its running phase, or while a Debug
  test holds the host. Restart waits for `appStarted`; Rebuild still waits for `appRunning`. A launch that hangs while
  starting or stopping is what a Restart has to get out of, and the panel's restart route stops such a host cleanly
  first, because a manual Restart sends its confirmation. A Debug test keeps blocking Restart from its preparation on: it
  owns the host for its whole run and is stopped from Debug Tests.
