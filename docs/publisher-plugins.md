# Publisher plugins

A publisher is a workspace plugin that makes a verified local WebXR build available at a stable HTTPS route. Hosting credentials and provider-specific code stay in the workspace. The panel has no standalone Build action. Publish reuses an unchanged successful build or builds automatically when needed; Run and Build package follow the same current-build rule without publishing.

## Declaration

An enabled package under `plugins/*` or `plugins/*/*` declares a module relative to its package root:

```json
{
  "xrBuild": { "publisher": "./src/publisher.ts" }
}
```

The module exports `publisher` or a default object with:

- `name`: unique lower-case stable plugin name stored in manifests.
- `label`: optional user-facing name shown by the panel's custom dropdown.
- `origin`: HTTPS public origin.
- `routePrefix`: optional path prefix; `apps` when omitted.
- `validate({id, slug})`: synchronous field errors.
- `status({id, slug})`: remote truth, including selected/deployed URL and operation state.
- `identities()` (optional, read-only): the `{id, slug}` of every app already published at the destination. The panel uses it once per workspace to give the embedded Launcher (route "") and UI Kit (`ui-kit`) the identity the site serves them under, since the embedded sources carry none.
- `publish({app, publication, log})`: publish the supplied build entry. Its pages already carry the app's Run settings as they
  were when Publish was pressed: the Headset ones while the app's Run platform is Headset, else those of an ordinary page.
  A desktop-only tracker becomes Hand off in that page (see [Hands](hands.md)); the publisher has nothing to resolve.
- `unpublish({publication, log})`: remove only that publication.

See `packages/control-panel/src/publishers.ts` for exact TypeScript interfaces.

## Launcher card

`publish`, `releases.publish` and `releases.activate` receive an optional `card`: `{ name, description, icon: { default,
color, shape, model } }`, the same contract the panel's project API carries for local previews. A publisher stores it
with the active deployment record and serves it in its inventory (`card` on each entry), so a launcher presents a
published app exactly like its local preview, without rebuilding the app, and the card follows the latest publish or
activation rather than the retained bytes. Reject a malformed card rather than storing it.

## Optional versioned releases

A publisher that retains immutable release history adds a complete `releases` object; the panel validates it at
discovery and rejects an incomplete one (all three members are required). Without it the publisher is a legacy
publisher: the panel offers Publish and, from the Live list, Unpublish only, shows no version controls and never sends
versioned requests.

- `releases.catalog({id, slug})`: read-only. Returns `{ revision, releases, requestedReleaseId, liveReleaseId, legacyLive }`.
  Each release is `{ releaseId, version, digest, createdMs, url? }`: an opaque publisher-issued ID (never a path or URL for
  the caller), a stable three-part version or `null` for a captured legacy deployment, the content digest, the creation
  time and, when the publisher serves its archives, the public HTTPS URL where that retained output can be previewed
  without deploying it (the panel's open link while that release is inspected). `revision` is a precondition token that changes whenever this identity's retained releases or its latest
  deployment decision change, and only then: unrelated site changes must not move it. `liveReleaseId` names the release
  verified live at the canonical route; `requestedReleaseId` the latest decision; `legacyLive` is true when a verified
  deployment exists that no retained release describes. A catalog read must never migrate or write remote state.
- `releases.publish({app, publication, version, expectedRevision, log})`: the verified build as a new release. Refuse a
  version that does not exceed the highest retained version, a retained version with different bytes and an
  `expectedRevision` that is no longer current; identical bytes under a retained version may reuse that release. The
  first versioned update of an unversioned deployment retains its exact verified bytes as a legacy release first.
  Returns `{ url, link, releaseId, version }` only after public verification.
  The page it receives already carries that version: the panel stamps it into the staged copy's `index.html` as
  `<meta name="app-version" content="0.1.1">` (replacing any such tag the build had), so the retained release, and any later
  activation of it, serves its own version for the runtime's `getAppVersion()`. A legacy `publish` gets no stamp.
- `releases.activate({publication, releaseId, expectedRevision, log})`: deploys the exact retained bytes of an owned
  release at the canonical route without rebuilding; refuses foreign releases, stale revisions and corrupt snapshots,
  and is a no-op for the verified live release.
- `releases.delete({publication, releaseId, expectedRevision, log})`: removes one owned retained release and its archive. Refuse
  the release deployed at the canonical route, the requested deployment, a foreign release and a stale `expectedRevision`;
  leave the live route, other releases and unrelated routes untouched, and move the catalog revision.

The panel validates app kind, publisher availability, identity, version syntax and catalog preconditions before it
queues a job and captures the decision (version or release ID plus revision) with the job; the publisher repeats the
ownership, integrity and revision checks before it mutates anything. Legacy `publish` must refuse an identity whose
release catalog already exists. Unpublish removes the live route and its active associations but keeps release
history; retained output in public storage is not confidential and is not erased by Unpublish. In the panel, Unpublish is
the delete button on that publisher's row of the Publish tab's Live list, for any publisher, after the same
confirmation. A developer removes a retained release that is not live with the confirmed Delete action. Version drafts live in the
project manifest (`publication.versions.<publisher>`), independent of package versions.

The bundled local provider bounds its history itself.
- What it keeps: the newest 3 releases per publication, plus the live release, the requested release and any release
  being read (a preview request, a `releases.hold({publication, releaseId})` or its `dependencies.readers` hook).
- When it prunes: inside its own lock, after a publish, activate or unpublish commits.
- How it removes a release: it rechecks the digest, journals the removal, commits the catalog without the release,
  then quarantines and deletes it.
- Version numbers: the catalog keeps a `highWater` version, so a pruned version can never be reused and the next
  version never goes backwards.
- What it reports: the mutation result carries `retention: { keep: 3, outcomes }`, and the panel records kept and
  failed releases in its cleanup ledger.
- What it never deletes: tampered, missing and uncatalogued releases stay with a named reason, and a production
  publisher's remote releases are never touched.
- Legacy store: the old `.xrb/local-publication` store is removed only by an explicit, confirmed
  `retireLegacyLocal`. That needs a completed import whose every copied file still matches its recorded hash, with no
  extra file, no writer and no enabled legacy service.

## Optional account and prerequisite

A publisher that publishes as the person using the panel adds an `account` object; the panel validates it at discovery
and rejects a publisher whose `account` lacks one of its functions:

- `account.status()`: read-only and fast, never interactive. Returns `{ state: 'signedIn' | 'signedOut' | 'unavailable',
  name?, detail?, problem? }`. `signedIn` needs a `name`; strings are bounded and must not contain control characters.
- `account.signIn({log, signal})`: the interactive sign-in, run as a cancellable panel job (Settings, **Sign in**).
  The panel re-reads `status()` afterwards and fails the job unless it reports `signedIn`.
- `account.signOut({log})`: run as a panel job (Settings, **Sign out**).

The panel stores no credential, and a publisher must never log a password, token or key.

A publisher whose destination needs a prerequisite adds both `setupStatus()` and `setup({log, signal})`, the same
shape as packager setup. `setupStatus()` is read-only and fast and returns `{ state: 'ready' | 'setup-required' |
'blocked', reason?, action? }`. While it is `setup-required`, Settings shows the button (labelled **Install**, or
`action` for a step that is not an installation, for example "Enable website hosting") with the **Prerequisite** chip;
while it is `blocked`, only the reason. `setup` runs as a cancellable job and succeeds only when a fresh
`setupStatus()` reports `ready`. Nothing installs on open, refresh or discovery.

While setup is not ready, or the account is not signed in, the panel marks the destination not configured with the
reason, so the Publish tab shows the usual warning block with its Configure link and the Publisher dropdown marks it.
After an account or setup job the panel re-discovers publishers, so the destination updates without a restart. A
publisher without an enabling setting shows its account row in its plugin's general Settings section.

## Loading new code without a restart

A bundled plugin's publishers and packagers are loaded from the application component generation that Rebuild
prepares. When Rebuild prepares a new generation, the panel can load the new code in place instead of restarting,
but only for a package that declares it can be swapped:

```json
{
  "xrBuild": { "reload": "in-place", "publishers": [{ "module": "./src/service.mjs" }] }
}
```

Declaring `"reload": "in-place"` promises that each service object the package creates either holds nothing between
calls, or releases all of it in an optional `close()` (a loopback server, a timer, a child process). Before the new
generation's services are created, the panel waits for status reads already started on the old ones (at most 10 s)
and then calls `close()` on each old service, at most 5 s each. `close()` must be safe to call more than once. State
kept at module level starts empty in the new generation. A package without the declaration, a `close()` that throws
or takes too long, or a new module that fails to load makes Rebuild restart the panel, as before, and its log says
why. Every bundled package with a publisher or packager declares `in-place` (a test checks this), so a new one
decides explicitly. Workspace-origin plugins load from their source folder and still need a restart for changed
code. `XRB_PLUGIN_RELOAD=restart` makes the panel restart after every plugin services reload.

## Required behavior

A publisher must own route assignment by stable publication ID rather than project folder. It must preserve unrelated routes and root files, serialize conflicts, avoid force-overwriting newer state, verify the public result, and preserve or restore the last-known-good complete site after failure. Status must not claim success before public verification.

The app path contains browser files only. Reject links, traversal, credentials, private files and source maps when the publication policy excludes them. Signing material must never enter the publisher.

## Approved content-branch implementation

The first private implementation uses a content branch named `apps`:

1. Fetch and check out the complete current branch without sparse checkout.
2. Verify route ownership in its tracked inventory.
3. Replace only `apps/<slug>/`, or remove only that route for Unpublish.
4. Rebuild the origin-root package-association document from explicit active records.
5. Preserve the root page, custom-domain marker, no-processing marker and every unrelated route.
6. Commit the complete transaction and push normally.
7. On non-fast-forward rejection, fetch current state, revalidate ownership, reapply and retry; never force-push.
8. Wait for hosting completion and verify the origin root, route and association document.
9. On a failed build or verification after push, revert the publication commit and verify the restored site. A build
   the hosting has not finished when its wait ends is not a failure: keep the commit, which goes live when the build
   finishes, and say so.

Git history is the durable inventory and rollback log. Generated content belongs only on the content branch, never the core development branch. A private publication repository or atomic object-store plugin can replace this implementation later without changing the panel contract.

## Bundled Azure implementation

`embedded/plugins/publisher-azure` publishes into the `$web` container of the user's own storage account static
website, signing in with the Azure command-line tool. It declares an account, a prerequisite (the tool, then website
hosting) and two choice fields (subscription, storage account). A lease on `xrb/inventory.json` serializes writers,
and a conditional write on its entity tag commits each change; each live route is a copy of one retained release under
`releases/<publication-id>/<release-id>/`. See its [README](../embedded/plugins/publisher-azure/README.md).

## Installed packages

Browser and installed-headset use the same canonical app URL. For a configured WebXR app, the panel passes that publisher-derived route to the packager as `PackagerBuildOptions.launchUrl`; a packager must not expose a second web-folder setting. Package creation is separate from publication. An external packager may explicitly ask the publisher to register package identity and certificate fingerprints at the origin root, but it must not pass a key or password. Moving or retiring an associated route requires explicit confirmation and normally requires a replacement package.
