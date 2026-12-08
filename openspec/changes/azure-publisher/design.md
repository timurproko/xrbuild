## Context

The panel discovers publishers from plugin packages (`xrBuild.publisher(s)` in `package.json`) and talks to them only
through `packages/control-panel/src/publishers.ts`: `validate`, `status`, `publish`, `unpublish` and the optional
complete `releases` capability. The bundled WebXR plugin provides a loopback destination and a Git content-branch
production destination. A destination that still needs setup returns `configured: false` with a
`configurationProblem`; the Publish tab then shows a result block with a Configure link to the plugin's Settings
module. Plugin config fields are static (`text`, `number`, `boolean`) and declared in `xrb-plugin.json`.

Two things are missing for a cloud account destination: a way to sign in, and a way to choose a destination from
lists that only the signed-in account can produce.

## Goals / Non-Goals

**Goals:**
- Publish, update, activate, delete and unpublish to Azure with the Publish tab exactly as it is today.
- Sign in as the user, with no credential stored by the panel or the plugin.
- Keep the engine generic: no provider branch in core.
- Never leave a half-published app live, and never overwrite another writer's newer state.

**Non-Goals:**
- Login-protected apps, custom domains, content delivery networks.
- Creating subscriptions, resource groups or storage accounts.
- More than one Azure destination per workspace.
- Built-in sign-in without the command-line tool.
- Updating or uninstalling the command-line tool.
- Migrating publications between publishers.

## Decisions

### Hosting: Storage account static website

Each app and each retained release is a folder of blobs in the `$web` container, which maps directly onto per-app
routes and immutable release archives. Alternatives: a static web app service replaces the whole site on every
deployment, so one app's publish would re-upload every app and retained releases have no home; a web server costs
by the hour to serve static files.

Layout inside `$web`:

| Path | Content |
| --- | --- |
| `<prefix>/<slug>/…` | the live app at its canonical route (`prefix` defaults to `apps`) |
| `releases/<publication-id>/<release-id>/…` | immutable retained output; also its public preview URL |
| `xrb/inventory.json` | route ownership by publication ID, release catalogs, requested and live release, launcher cards |

Anything else in the container, including a root page, is never read or written.

### Sign-in: the Azure command-line tool as token provider

`account.signIn` runs the tool's interactive login (system browser) as a panel job; `account.status` reads the
tool's current account; data calls obtain short-lived access tokens from the tool per operation, for the management
endpoint and the storage endpoint. The tool is a first-party client, so it works in directories that require admin
consent for unknown applications, and it owns token storage. Alternative: a built-in authorization-code flow needs
its own application registration, tenant admin consent in many organisations and a safe token store; deferred, and
isolated behind `src/account.mjs` so it can replace the tool without touching the publisher or the UI.

A missing tool is a setup prerequisite (next section), not an error the user has to decode. Sign out signs the tool out on that computer, and the Settings row says so.

### Core: optional `account` capability on `Publisher`

```ts
interface PublisherAccount {
  status(): Promise<{ state: 'signedIn' | 'signedOut' | 'unavailable'; name?: string; detail?: string; problem?: string }>;
  signIn(o: { log(message: string): void; signal: AbortSignal }): Promise<void>;
  signOut(o: { log(message: string): void }): Promise<void>;
}
```

Validated at discovery like `releases`: declared but incomplete rejects the publisher. The panel queues `signIn` and
`signOut` as jobs and shows the existing progress dialog. Strings are bounded and control characters rejected, like
`configurationProblem`.

### Core: optional publisher setup, mirroring packager setup

A publisher MAY export `setupStatus()` returning `{ state: 'ready' | 'setup-required' | 'blocked', reason? }` and
`setup({ log, signal })`, the same shape as `docs/packager-setup.md`. While not ready, the plugin's Settings page shows
the existing **Install** button and **Prerequisite** chip in place of the account row, and the publisher reports
`configured: false` with the reason, so the Publish tab shows the usual block and Configure link. Install runs as a
background job in the shared progress dialog; afterwards the panel calls `setupStatus` again and marks the job
successful only when it is ready. Status is fast and read-only; nothing installs on open or refresh.

The Azure plugin installs the command-line tool with the system package manager, using one fixed package ID and
fixed non-interactive arguments from its trusted source; no command, ID, URL or argument comes from the browser.
Without a package manager the state is `blocked` with the reason. A Windows administrator prompt may appear; no
reboot is requested. The tool is then located in its supported install location, not only on the panel's old PATH.

### Core: no new Publish tab UI

A signed-out publisher keeps using `configured: false` and `configurationProblem`. The panel re-discovers publishers
after an account job and after a config save, so the entry updates without a restart. The existing result block
gains a warning variant used for the not-configured case; error results keep the error outline. Both use the normal
text colour. The Publisher dropdown's `data-marks` gets `warn` for an unconfigured or unreachable destination.

### Core: plugin-supplied `choice` config fields

`xrb-plugin.json` config may declare `{ "type": "choice", "dependsOn": ["otherKey"] }`. The plugin's service module
exports `configChoices(context, key, values)` returning `{ options: [{ value, label, detail? }], problem? }`. The
settings UI renders the shared dropdown, requests options when the field is shown and when a dependency changes, and
shows `problem` as the field hint. The saved value is the option `value`; a saved value no longer offered stays
selected and is flagged. Options are capped (200) and validated server-side before reaching the page.

The Settings page shows the account row (name, Sign in or Sign out) for a plugin whose publisher declares
`account`, above its config fields.

### Plugin: publication transaction

All operations on one site are serialized by a blob lease on `xrb/inventory.json` and committed by a conditional
write on its entity tag.

1. Acquire the lease; read the inventory; check route ownership by publication ID and `expectedRevision`.
2. Publish only: upload the build to `releases/<publication-id>/<release-id>/` and read back sizes and digests.
3. Copy the release into `<prefix>/<slug>/`: every file except the entry document first, the entry document last.
4. Fetch the public URL until it serves the new entry document or the verification timeout passes.
5. Write the inventory conditionally, then delete live files the new release does not contain; release the lease.

On failure after step 3 the previously live release is copied back and verified; with no previous release the route
is removed. A stale lease is broken only after its duration expires, never by force. `status` and
`releases.catalog` only read. The catalog `revision` is derived from this publication's own inventory record so
unrelated apps do not move it.

Entry documents are uploaded with `no-cache`; other files with a long immutable lifetime when their name carries a
content hash. Content types come from a fixed extension table.

### Plugin: destination readiness

`createPublisher` returns `configured: false` while the account is signed out or unavailable, or subscription or
storage account are unset. Selecting a storage account checks that website hosting is enabled and that the account
can write blobs; a missing data role is reported with the role name to request. Enabling website hosting is an
explicit action on the Settings page, never a side effect of publishing. The origin is the account's website
endpoint, or the optional Public address when set.

## Risks / Trade-offs

- Blob storage has no atomic folder swap → entry document last, stale files removed only after verification, so a
  visitor loads the old or the new app.
- A content delivery layer in front may serve stale files → verification waits up to the timeout and then fails
  with a message naming caching; the app is not rolled back when the origin already serves the new bytes.
- The command-line tool changes its output format → only its JSON output is parsed, behind one module with tests on
  recorded output.
- Owner rights on a storage account do not grant blob access → checked when the account is chosen, with the role to
  request.
- Everything published, including retained releases, is public → stated on the Settings page.
- A vendor name enters the public repository → approved by the maintainer for this plugin; core stays neutral.

## Migration Plan

Additive. The plugin is off by default and existing publishers and manifests are untouched. Turning the plugin off
hides the destination; published sites stay as they are. Rollback is reverting the change.

## Open Questions

None.
