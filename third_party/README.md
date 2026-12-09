Fetched core native binaries no longer live here: `pnpm fetch-deps` puts them in the git-ignored
`.cache/native-deps/` and moves an older checkout's entries from this folder there. Workspace plugins keep the
workspace's own `third_party/`. Nothing here is committed except this file.
