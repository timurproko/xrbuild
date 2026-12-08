# Azure publisher

Publishes WebXR apps to the static website of **your own** Azure Storage account, signed in as you. It is off by
default: until you turn **Azure** on in Settings it adds no Publisher entry, starts no process and contacts nothing.
It ships no account, site, key or default destination, and it creates no Azure resource.

**Everything published is public**, including every retained release.

## Setup

1. Settings → Azure → turn **Azure** on.
2. **Install** (Prerequisite): installs the Azure command-line tool, which signs you in. On Windows this runs
   Windows Package Manager with the fixed package `Microsoft.AzureCLI` and non-interactive arguments; Windows may ask
   for administrator approval, and no restart is requested. On macOS it runs `brew install azure-cli`. Without a
   package manager (and on Linux) setup is blocked: install the tool yourself, then refresh. Nothing is installed
   unless you choose Install.
3. **Sign in**: opens the Microsoft sign-in page in your browser. **Sign out** signs the tool out on this computer.
4. Choose the **Subscription**, then the **Storage account** (general-purpose v2 or block blob), and Save.
5. If static website hosting is off for that account, **Enable website hosting** turns it on (index document
   `index.html`). It is never turned on by publishing.

The site address is the account's website endpoint (`https://<account>.<zone>.web.core.windows.net`), or the
**Public address** under Advanced when a domain or content delivery network of yours points at it.

## Roles

| To | You need, on the storage account |
| --- | --- |
| Publish, update, activate, delete, unpublish | **Storage Blob Data Contributor** (owner or contributor rights alone do not grant blob access) |
| Read or enable website hosting | **Storage Account Contributor** (or Owner/Contributor), or enable it once in the Azure portal |
| List subscriptions and storage accounts | Reader |

Settings names the missing data role when you choose an account you cannot write to.

## Layout in `$web`

| Path | Content |
| --- | --- |
| `<prefix>/<slug>/…` | the live app at its route (`prefix` defaults to `apps`) |
| `releases/<publication-id>/<release-id>/…` | immutable retained output; also its public preview |
| `xrb/inventory.json` | route ownership by publication ID, release catalogs, live releases and launcher cards |

Anything else in the container, including a root page, is never read or written.

## How a change is made

Every change takes a 60-second lease on `xrb/inventory.json` (renewed while it runs) and commits with a conditional
write on its entity tag. Another writer's lease is waited for up to 90 seconds and never broken. A publish uploads
the build to a new release folder and checks sizes and digests, copies it to the route with the entry document last,
waits until the public address serves the new entry document, commits the inventory and only then removes files the
new release lacks. If verification fails the previous release is copied back and verified, or the route removed when
there was none; a failed inventory write restores the previous app the same way. Removing old files after a
successful commit only logs a warning on failure, since the new app is already live and retained. Entry documents are served `no-cache`; content-hashed files for a year. An unversioned update
replaces the previous unversioned release; an app with versioned releases only takes new versions.

## Limits

- One storage account per workspace; no login-protected apps; no custom domain or content delivery setup.
- Every app needs its own slug (no app at the prefix root).
- At most 20,000 files or 500 MB per build. Links, `.env` files, keys, certificates and source maps are refused.
- A cache in front of the site may delay verification up to the timeout (Advanced; 120 s by default).
- Only the tool's JSON output is read; tokens are fetched per operation and never stored or logged.

## Tests

`node --test --test-concurrency=1 test/*.test.mjs` uses fakes only: recorded command-line tool output, a fake
installer, a fake management API and an in-memory storage container with its public website. Nothing is installed,
no sign-in happens and no Azure service is contacted.
