## Why

Some features need small open-source files that are not ours (models, licences, data, later perhaps source)
committed exactly as their authors published them. Upstream bytes can spell names the core name rule bans, for
example a copyright line in a licence or a registry id inside a data file. Today the only way to commit such a
file is a per-file name-guard exception, and the confidentiality rule forbids exceptions added to pass a check.
A first consumer (the controller models change) already needs one. A single generic, verified area removes the
need for any per-file exception without opening a loophole for private names or for our own code.

## What Changes

Builds on the prerequisite move of fetched native binaries out of `third_party/` into the ignored
`.cache/native-deps/` (separate change `native-deps-cache`, planned in design.md). After it the rule is simple:
`third_party/` is committed and not ours, `.cache/` is fetched and never committed.

- `third_party/` is tracked. `third_party/README.md` is our only file there; every other entry is a vendored
  package folder `third_party/<id>/` (neutral id) with a strict manifest `vendored.json` (upstream name, URL,
  version, pinned archive, licence id and licence file, size and SHA-256 of every file) and a `files/` folder
  holding the upstream files byte for byte, in the upstream layout.
- New tool `tools/vendored` (`pnpm vendored`): `verify` checks every package offline against its manifest;
  `verify --upstream` downloads each pinned public archive and fails unless every committed file is byte-identical
  to the archive entry; `add`, `update` and `remove` (the re-vendor script) are the only writers of a package.
- The name guard skips path and content checks under `third_party/` only for files that verify against their
  manifest. It fails on an unlisted file, a size or hash mismatch, a missing or unlisted licence file, an invalid
  manifest, a disallowed licence or host, a size above the limit, any other file in the area, or a banned name in
  our own manifest field. The editor hook refuses every hand write into a package folder.
- The public-history audit applies the same verified exemption per commit, and checks everything else as before.
- A build staging helper copies vendored files only after hash verification and always adds the licence file and
  a generated notice. Built packages still pass the unchanged leak gates; source export keeps omitting
  `third_party/`.
- `.gitattributes` marks package folders `-text` so hashes hold with `core.autocrlf`.
- `docs/confidentiality.md`, `openspec/config.yaml`, `README.md`, `docs/development.md` and
  `third_party/README.md` describe the area, the rules for additions and the size guideline.
- No package is vendored by this change.

## Capabilities

### New Capabilities

- `vendored-material`: the tracked third-party area, its manifest, the upstream identity check, the re-vendor
  tool, the size guideline and how builds stage vendored files.

### Modified Capabilities

- `name-guard`: verified vendored files are exempt from path and content checks; everything that does not verify
  fails; the editor hook refuses hand writes into package folders; the public-history audit applies the same rule.

## Impact

- `.gitignore`, `.gitattributes`, `third_party/README.md`.
- `tools/vendored/` (new), `tools/name-guard/name-guard.mjs`, `tools/public-history/audit.mjs`,
  `.github/workflows/ci.yml` (one step), their tests.
- `docs/confidentiality.md`, `openspec/config.yaml`, `README.md`, `docs/development.md`.
- Draft PR 165 (controller models) rebuilds on this area instead of its own per-file exception.
