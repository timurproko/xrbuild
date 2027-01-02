Committed upstream material that is not ours, byte for byte as its authors published it: one folder per package,
`third_party/<id>/`, with a `vendored.json` manifest (upstream, pinned archive or, for material published only as single files, pinned file URLs, licence, size and SHA-256 of every file)
and the upstream files under `files/`. Only `pnpm vendored add|update|remove` writes a package, and the name guard
fails any file here that does not match its manifest. This README is the only file of ours in the folder. Fetched
native binaries live in the git-ignored `.cache/native-deps/` (`pnpm fetch-deps`). Rules:
[Confidentiality](../docs/confidentiality.md#vendored-material).
