# vendored-material Specification

## Purpose

Defines the tracked area for unmodified public open-source material, its per-package manifest, the checks that
prove its files equal their published upstream, the tool that writes it, its size limits and how builds stage it.

## Requirements

### Requirement: third_party holds only committed upstream material

Git SHALL track `third_party/`; it SHALL hold only `third_party/README.md` and package folders `third_party/<id>/`.
Fetched dependencies SHALL live in the ignored `.cache/` folder, never in `third_party/`. Git SHALL not convert line
endings of any file in a package folder.

#### Scenario: Fetched binaries stay out of Git
- **WHEN** `pnpm fetch-deps` writes its pinned native binaries
- **THEN** they land under `.cache/` and `git status` lists none of them

#### Scenario: Line endings are kept
- **WHEN** the text attribute of a path in a package folder is read
- **THEN** it is unset, so checkout and commit never rewrite its bytes

### Requirement: Each vendored package has a strict manifest

Each package SHALL live in `third_party/<id>/` with a neutral id equal to its manifest `id`, a `vendored.json`
naming upstream name, URL, version, a pinned https archive with SHA-256, an allowed licence id and licence file, and
the size and SHA-256 of every file under `files/`. No other file SHALL live in the folder.

#### Scenario: Valid package verifies
- **WHEN** every file under `files/` is listed with matching size and SHA-256 and the licence file is listed
- **THEN** `pnpm vendored verify` succeeds

#### Scenario: Unknown manifest key fails
- **WHEN** `vendored.json` holds a key the schema does not define
- **THEN** `pnpm vendored verify` fails naming the key

#### Scenario: Disallowed licence or host fails
- **WHEN** the licence id is not in the allowed list or the archive URL is not https on an allowed host
- **THEN** `pnpm vendored verify` fails naming the package

### Requirement: Vendored files equal their published upstream

`pnpm vendored verify --upstream` SHALL download each selected package's pinned archive, check its SHA-256, and fail
unless every listed file is byte-identical to the archive entry at the same relative path. CI SHALL run it for every
package changed by a pull request.

#### Scenario: Changed byte is caught
- **WHEN** a committed file and its manifest hash both differ from the archive entry
- **THEN** `verify --upstream` fails naming the file

#### Scenario: File absent from the archive is caught
- **WHEN** a listed file has no entry in the pinned archive
- **THEN** `verify --upstream` fails naming the file

### Requirement: Only the vendored tool writes package folders

`pnpm vendored add` and `update` SHALL copy selected archive entries byte for byte, always include the licence file,
and write the manifest; `remove` SHALL delete one package folder. The tool SHALL never change a file's bytes.

#### Scenario: Re-vendor from a new archive
- **WHEN** a maintainer runs `pnpm vendored update <id> --archive <url>`
- **THEN** the recorded selection is copied from the new archive and the manifest records the new archive hash, sizes and hashes

### Requirement: Size limits keep large material fetched

A vendored file SHALL be at most 4 MiB, a package at most 8 MiB and the whole area at most 32 MiB; verification
SHALL fail above any limit. Larger or platform-specific material SHALL stay a fetched dependency.

#### Scenario: Oversized package fails
- **WHEN** a package's listed files total more than 8 MiB
- **THEN** `pnpm vendored verify` fails and names the limit

### Requirement: Builds stage vendored files with their licence and notice

A build SHALL copy vendored files only through `stageVendored`, which verifies the package, copies the selected
listed files and the licence file into a consumer-chosen folder, writes a generated notice and returns file hashes.
Package leak gates SHALL apply to staged vendored files unchanged.

#### Scenario: Staged copy carries licence and notice
- **WHEN** a consumer stages a subset of a package
- **THEN** the destination holds those files, the licence file and a notice naming upstream, version, URL and licence id

#### Scenario: Tampered package is not staged
- **WHEN** a listed file's bytes no longer match the manifest
- **THEN** `stageVendored` fails and writes nothing
