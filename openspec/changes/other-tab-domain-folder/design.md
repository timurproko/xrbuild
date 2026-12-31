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

## Risks / Trade-offs

- Resolving a known folder starts PowerShell, so the first press takes about a second; later presses reuse it.
