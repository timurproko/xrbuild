# Confidentiality

This repository is public. The private workspace (`.xrbuild/`) is not. These rules keep the two apart.

## Names stay out of the core

- Never use a proprietary name - a vendor, product or SDK, client, person, or where code came from - in core files,
  paths outside `.xrbuild/`, OpenSpec artifacts or commit messages. Describe the role instead ("a 3D display", "a hand
  tracker", "a station platform"); in examples use made-up names (`stereo-panel`, `tracker`, `station`). The entire
  private `.xrbuild/` clone is outside the core naming rule: plugin paths, project samples, manifests and
  pinned LFS dependency filenames may use external names. No `.xrbuild/` exception applies to core contents.
  Do not publish `.xrbuild/` or its LFS objects as part of a public export.
- Unmodified public open-source material that is not ours (models, licences, data) lives in `third_party/<id>/`,
  byte for byte as its authors published it, with a `vendored.json` manifest. Its upstream bytes and paths may spell
  external names; the package folder id is ours and stays neutral. Only `pnpm vendored add|update|remove` writes a
  package; the name guard exempts a file there only when it matches its manifest, CI checks that it matches the pinned
  public archive, and any other file there fails. Never put our own files, patched files or private material there:
  this is not an exception mechanism, and no per-file exception exists. Our code, docs, specs, commits and pull
  requests refer to a vendored package by its id and its role. See [Vendored material](#vendored-material).
- `pnpm check:names` (`tools/name-guard`) enforces that boundary from hashes only (`banned.sha256`, no plain list anywhere);
  an editor hook refuses such edits and installing dependencies enables a pre-commit check. To ban another name:
  `pnpm names add <name>` (`--exact` for one whose lower-case form is an ordinary word), then commit the hash file.
- A concrete integration belongs in the selected workspace (`.xrbuild/plugins/<name>` for repository development)
  or, after an explicit public export audit/approval, in `embedded/plugins/<name>`. Never put concrete integration
  branches in the generic engine. Core features reach plugins only through the C ABI (`native/plugin-sdk/include/xrb_plugin.h`), the host channel
  and the packager contract (`packages/control-panel/src/packagers.ts`). A plugin-specific need is a plugin key
  (`--plugin.<name>.<key>=`), a capability or a new neutral ABI call, never a plugin branch in the core.
- Docs and specs describe roles ("a display plugin", "a station platform"), not plugins.

## No build-tool name in what ships

A package is the customer's app, so nothing it ships names the build tool (`xrb`, `xr-build`, `XR Build`, any case).

- Use the neutral `app` names for everything that reaches a package: `app-host.exe`, plugin DLLs `app_<name>.dll`
  exporting `app_plugin_query` and `app_<role>_create`, and `app`/`APP_` for string literals compiled into the host
  or a plugin: process, mutex, event and pipe names, window classes, environment variables, log and data folder
  names, HTTP headers, page globals, messages, JSON keys and the export names of any library a package ships.
- Source-only identifiers never reach a package and may keep the old prefix: `Xrb*` typedef names, `XRB_*` macros and
  enum values, CMake variables, and workspace manifest names such as `xrb-plugin.json`. A struct, class or enum tag
  is not source-only: a C++ binary carries it in the type names it records for lambdas, `std::function` and
  exceptions, so the plugin SDK's structs are tagged `App*` behind their `Xrb*` typedefs. Name such a type `App*`.
- The app runtime reads and writes only `app-` launch parameters. The panel, which never ships, adds the earlier
  names when it launches an app built with the previous SDK.
- There are no exceptions: Build and source export apply the same rule to the host and plugin DLLs. Never add one
  to pass a check.
- The package leak gate refuses the joined forms anywhere in a file, and the short name on its own where it is a
  name: in text as a string, member, key or camel-case word; in a binary as a NUL-terminated string or a camel-case
  word of one, so chance letters in compressed vendor bytes do not count.
- Three checks enforce this. `test/native-literal-names.test.ts` checks the string literals of the shipped native
  sources on every pull request, without a native build. The package leak gate checks the built files. The public
  build job (`docs/ci-build-gates.md`) extracts each Desktop and Source ZIP it produces and scans every file again
  with the gate's rule, so a pull request that lets the name into an archive fails.

## Vendored material

- Only publicly downloadable open-source material under a permissive licence is vendored: MIT, BSD-2-Clause,
  BSD-3-Clause, Apache-2.0, ISC, Zlib, BSL-1.0, CC0-1.0, CC-BY-4.0, OFL-1.1, MgOpen Font (`LicenseRef-MgOpen-Font`) or Unlicense, from an https archive on
  registry.npmjs.org, codeload.github.com, github.com or objects.githubusercontent.com. The manifest pins that archive
  by SHA-256 and lists the licence file, which is always vendored.
- Each addition, update or removal is a reviewed pull request step made with `pnpm vendored`; the pull request's
  vendored diff is only what the tool wrote.
- Size guideline (enforced): at most 4 MiB per file, 8 MiB per package and 32 MiB for all of `third_party/`.
  Anything larger, platform-specific native binaries and anything only some machines need stay fetched
  dependencies (`pnpm fetch-deps`), never committed.
- Whatever ships copies vendored files with `stageVendored()`, which adds the licence file and a generated notice.
  The package leak gates apply to them unchanged. Source export leaves `third_party/` out.
- The public-history audit exempts a vendored file only where that commit's manifest verifies it.

## What belongs where

- Generic engine code and approved public modules under `embedded/` belong to this repository. `embedded/` is
  core-owned, not another repository; it shares plugin and project layouts with the selected user workspace.
- Private-only code belongs to the private repository, with nothing added here for it. Work that needs both is
  changed in each repository separately.
- Never put private repository links, source inventories or client details in anything public: code,
  documentation, specifications or commit messages.

## Approved controller-reference adaptation

The owner explicitly approved this public panel-UI adaptation on 2026-12-11 after inspecting both hands. It is
converted/cropped public reference artwork with project overlays, not an independently drawn original. This
reviewed snapshot is limited to the following files (SHA-256 of UTF-8 bytes with LF line endings):

| Panel UI file | Approved SHA-256 |
| --- | --- |
| `packages/control-panel/ui/shared/controller-reference-derived.svg` | `913456c72fa6a18fea185811bc7bdf77346921cc570b15426d5d72c14cf8b572` |
| `packages/control-panel/ui/shared/controller-reference-attribution.txt` | `aa2c630597457e0448311a7f6a797a978ada78bc4354fb183b476ef2baf5b43a` |
| `packages/control-panel/ui/shared/controller-art.js` | `5258984c14a99a1e3efad86e21ddc2b25f59fee016b1c93b59c3993ff4de2cd9` |

Source: public controller reference pack v1.8, entry `Controller_Pro_01.ai`, SHA-256
`c7abf4b97d5eb67083ee6c3f9ebf0b58afc0c3aa6172bad28df0b1623e89db36`.
The accompanying notice records the restricted product-reference terms and original ownership of artwork and
trademarks. Approval covers this panel controller-input reference only, not a general-purpose art licence or a
customer-app payload. No original reference-pack files, private history or binaries are imported. This is an
explicitly reviewed adaptation, not a vendored third-party package; naming and integrity checks remain unchanged.

## Commit addresses

- A commit names people only by GitHub no-reply addresses (`<id>+<login>@users.noreply.github.com`, shown under
  Emails in your GitHub settings): as author, as committer, and in trailers such as `Co-authored-by` or
  `Signed-off-by`. A personal or work address never goes into a commit, its message or its files, because commits
  stay readable by their ID even after a branch is deleted.
- Set the address for this repository with `git config user.email <id>+<login>@users.noreply.github.com`.
  `GIT_AUTHOR_EMAIL` and `GIT_COMMITTER_EMAIL`, where an environment sets them, win over that setting.
- The shared pre-push check (run by `.githooks/pre-push` through `tools/workflow-bootstrap`; rule and repair steps in
  `docs/commit-addresses.md` of timurproko/MyWorkflows) refuses a push whose new commits break this rule. Its start
  date is set there; older commits do not hold a push.

## Local signing identities

Per-app headset signing storage under `config/plugins/platform-headset/signing/` is private machine state, including operation controls and temporary generations. Explicit Build creates an absent identity automatically with current-user permissions; existing/partial files are never replaced. Before writing secrets, Build establishes the workspace ignore entry and refuses already tracked signing paths. Never force-add signing material. Development snapshot copying inventories only metadata (device/file ID and link count) under signing storage; it never reads its file contents. A neutral-named hardlink to any protected identity is refused before copying, even inside dependency/runtime folders. Normal non-signing hardlinks can be copied independently into development snapshots, including pnpm's default external-store links; the signing file-ID check always runs first, even inside dependency trees. Source/package delivery inputs separately retain their strict ownership checks and the narrow audited source-mirror exception. Every snapshot audit and copy, including reuse, checks one combined protected file-ID set from the source workspace, runtime storage and the existing snapshot, so a snapshot file aliasing the source's identity is refused; snapshots made before this isolation require explicit refresh/new storage because independent copies no longer retain their original file identity. Refresh preserves the old snapshot's development identities in the private development identity store and keeps the old snapshot as one backup until the next successful start; it never copies credentials into the new workspace. Package and source gates refuse signing material. Keep both identity files in a private encrypted backup outside Git and snapshots. These are local-development identities, not release signing; losing the original key prevents updates to installed apps.

## Public export

- Moving private source into this repository is a separate decision, never a side effect of other work. Approval
  to implement something is not approval to export private source.
- Every public snapshot needs an exact audited allowlist and explicit owner approval, and never brings private
  history with it.
- Detaching the private workspace did not remove private history from earlier commits. Keep hosting private until
  an isolated history audit and a separate licensing review say otherwise.
- That licensing review also covers video. The display host ships FFmpeg's LGPL shared build under the GNU Lesser General
  Public License, version 3 or later: a public release names that version, ships its licence text and the source notice
  (`native/host/FFMPEG-NOTICE.txt`) and keeps the libraries replaceable as separate DLLs. Whether H.264 and HEVC may be
  distributed without a patent licence is unsettled: it is decided by the owner before any public release that carries the
  encoders, and nothing in the build answers it.
