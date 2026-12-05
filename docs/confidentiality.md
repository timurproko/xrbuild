# Confidentiality

This repository is public. The private workspace (`.xrbuild/`) is not. These rules keep the two apart.

## Names stay out of the core

- Never use a proprietary name - a vendor, product or SDK, client, person, or where code came from - in core files,
  paths outside `.xrbuild/`, OpenSpec artifacts or commit messages. Describe the role instead ("a 3D display", "a hand
  tracker", "a station platform"); in examples use made-up names (`stereo-panel`, `tracker`, `station`). The entire
  private `.xrbuild/` clone is outside the core naming rule: plugin paths, project samples, manifests and
  pinned LFS dependency filenames may use external names. No `.xrbuild/` exception applies to core contents.
  Do not publish `.xrbuild/` or its LFS objects as part of a public export.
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
  names, HTTP headers, page globals and messages.
- Source-only identifiers never reach a package and may keep the old prefix: `Xrb*` types, `XRB_*` macros and enum
  values, CMake variables, and workspace manifest names such as `xrb-plugin.json`.
- The only exceptions are the exact reviewed compatibility names in `packages/control-panel/src/delivery-scan.ts`
  (the deprecated `xrb_` plugin lookup and older-SDK aliases). They are temporary; never add one to pass a check.
- Two checks enforce this. `test/native-literal-names.test.ts` checks the string literals of the shipped native
  sources on every pull request, without a native build. The package leak gate checks the built files.

## What belongs where

- Generic engine code and approved public modules under `embedded/` belong to this repository. `embedded/` is
  core-owned, not another repository; it shares plugin and project layouts with the selected user workspace.
- Private-only code belongs to the private repository, with nothing added here for it. Work that needs both is
  changed in each repository separately.
- Never put private repository links, source inventories or client details in anything public: code,
  documentation, specifications or commit messages.

## Public export

- Moving private source into this repository is a separate decision, never a side effect of other work. Approval
  to implement something is not approval to export private source.
- Every public snapshot needs an exact audited allowlist and explicit owner approval, and never brings private
  history with it.
- Detaching the private workspace did not remove private history from earlier commits. Keep hosting private until
  an isolated history audit and a separate licensing review say otherwise.
