## 1. Git tracks third_party as committed upstream material without line-ending conversion

- [x] 1.1 Precondition: `native-deps-cache` is merged (fetched binaries live in `.cache/native-deps/`); rebase on it.
- [x] 1.2 `.gitignore`: remove `third_party/*` and `!third_party/README.md`; keep `.cache/` ignored with a comment stating the rule; keep only the four legacy fetched names in `third_party/` ignored until migrated.
- [x] 1.3 `.gitattributes`: add `third_party/*/** -text`.
- [x] 1.4 Tests: `git check-attr text` is unset in a package folder and unspecified for `third_party/README.md`; `.cache/` paths are ignored.
- [x] 1.5 `tools/fetch-deps/native-deps.mjs` (from `native-deps-cache`): `gitIn` clears only repository-selecting variables and keeps `GIT_CONFIG_PARAMETERS`, `GIT_CONFIG_COUNT` and `GIT_CONFIG_KEY_n`/`VALUE_n` (a `safe.directory` passed by environment survives); `trackedLegacyPaths` tells "no `.git`" apart from "Git failed", and on failure the migration moves nothing and warns; independent of Git, an entry holding `vendored.json` is never moved. Tests for each case.

## 2. The vendored tool verifies, checks upstream and re-vendors packages

- [x] 2.1 `tools/vendored/` package (`@xr-build/vendored`, `pnpm vendored`): manifest schema, id rule, allowed licence ids and hosts, size limits as constants.
- [x] 2.2 `verifyArea(entries)`: pure offline verification over `{ path, bytes, mode }` returning verified paths and failures (unlisted, outside `files/`, stray file in `third_party/`, missing manifest, invalid or unknown keys, id mismatch, size or hash mismatch, missing or unlisted licence, licence or host not allowed, size limits, links).
- [x] 2.3 `verify --upstream [<id>...]`: download pinned archives (tar.gz and zip) into `.cache/vendored/`, check archive SHA-256, compare every listed file byte for byte; `--changed <base>` selects packages changed since a Git ref.
- [x] 2.4 `add`, `update`, `remove`: byte-for-byte copy of selected entries, licence file always included, manifest written; never edits bytes.
- [x] 2.5 `.github/workflows/ci.yml`: run `pnpm vendored verify --upstream --changed <base>` on pull requests and `verify --upstream` for all packages in the nightly job.
- [x] 2.6 Tests with local fixture archives (no network): each verify failure case, upstream mismatch, file absent from archive, archive hash mismatch, add/update/remove round trip.

## 3. The name guard exempts only verified vendored files and refuses hand writes

- [x] 3.1 `name-guard.mjs`: call `verifyArea` once per `check` / `check --staged` (staged blobs for staged mode, the whole package read from the index when any of its files is staged); skip path and content checks only for verified paths; report every failure with its reason.
- [x] 3.2 Name-check package folder names, manifest `id` and `third_party/README.md`.
- [x] 3.3 `hookDecision`: refuse any write under `third_party/<id>/`, naming the vendored tool.
- [x] 3.4 Tests, one per case: verified file with a banned word in contents and path passes; unlisted file; changed bytes; size mismatch; missing manifest; missing or unlisted licence; own file outside `files/`; stray file in `third_party/`; banned id; oversize; staged partial package; hook refusal; README and outside-area files still reported.

## 4. The public-history audit applies the same verification per commit

- [x] 4.1 `audit.mjs`: walk root trees first, run `verifyArea` per tree on its area blobs, then exempt a blob's contents only when every audited path of it is verified, and a path only when it is verified; report `vendored-unverified` otherwise.
- [x] 4.2 Tests: verified vendored blob with a banned name passes; the same blob at an unverified path is reported; an unlisted area blob is reported; existing findings unchanged.

## 5. Builds stage vendored files with their licence and notice

- [x] 5.1 `tools/vendored/stage.mjs` `stageVendored(id, destination, { include })`: verify, copy selected files and the licence file, write `NOTICE.txt` from the manifest, return `{ path, size, sha256 }[]`; refuse a destination with a `third_party` segment or an existing file clash.
- [x] 5.2 Tests: subset staging carries licence and notice; tampered package stages nothing; the package leak gate passes over a staged fixture.

## 6. Docs and project rules describe the vendored area

- [x] 6.1 `docs/confidentiality.md`: the vendored-area bullet (verified unmodified public open-source material only; never our files, never private material; no per-file exceptions).
- [x] 6.2 `openspec/config.yaml` context: the same rule in one sentence.
- [x] 6.3 `README.md` Dependencies, `third_party/README.md`, `docs/development.md`: `third_party/` committed and not ours, `.cache/` fetched; `pnpm vendored` commands, addition rules, size guideline, focused tests.
