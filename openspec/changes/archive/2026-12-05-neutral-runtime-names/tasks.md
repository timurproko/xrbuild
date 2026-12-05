## 1. Core plugins build neutral names

- [x] 1.1 Build the embedded input-hands plugin and SDK test plugins as `app_*.dll` exporting `app_plugin_query` and `app_*_create`.
- [x] 1.2 Load `app_*` first in the host and provider-session worker, keep `xrb_*` as the deprecated fallback, and update the SDK header documentation.
- [x] 1.3 Update host-build discovery, native tests and panel tests for the new plugin names.

## 2. Neutral host image

- [x] 2.1 Build the host as `app-host.exe` with neutral PDB name, mutex, event, pipe, window class, lease env var and page messages, in the host and helpers together.
- [x] 2.2 Give a packaged host its own data folder and log name, keeping the development panel's folder.
- [x] 2.3 Keep older-SDK aliases only as exact reviewed names in the host until the follow-up removes them.
- [x] 2.4 Update panel host artifacts, packaging, Desktop packager, app-icon renderer, hand-session helpers, CI paths and tests.

## 3. Pins and rebuild

- [x] 3.1 Rename the prerequisites artifact key, bump the host runtime version and re-pin the reviewed producer, with a test that an old receipt asks for Rebuild.

## 4. Leak gate

- [x] 4.1 Remove the host-image exception and report an `xrb_*` plugin DLL as a deprecated name in job output, with gate tests.
- [x] 4.2 Scan real Desktop packages under the strict gate and fix any finding at its source.
- [x] 4.3 Update docs and specs that name the old files.

## 5. Naming rule

- [x] 5.1 Document the no-build-tool-name rule for shipped names in docs/confidentiality.md.
- [x] 5.2 Check the string literals of shipped native sources against the leak-gate pattern and reviewed names on every pull request, with tests.

## 6. Preparing page wording

- [x] 6.1 Title the development Preparing page Preparing your workspace, show one line with the file count or step, and show a failure as the title plus one line with the reason and what to do.

## 7. Snapshot preparation after an SDK change

- [x] 7.1 Prepare a development snapshot when a workspace plugin's native build is from another SDK, failed or incomplete: warn, leave its binaries out so it is built in the panel, with a test.

## 8. Rebuild notice during a rebuild

- [x] 8.1 Hide the Rebuild needed toasts while a rebuild or update runs and raise them again after it only if still needed, with a browser test.

## 9. Workspace packages on Rebuild

- [x] 9.1 Report stale workspace packages as Rebuild needed and install them in an explicit Rebuild, restarting after, with a test.
- [x] 9.2 Count a workspace as installed when the folders its lockfile installs have their links, ignoring archived projects and nested libraries pnpm does not link, with a test.

## 10. Close after success

- [x] 10.1 Show a primary Close as the one action when a rebuild, build or prerequisite install succeeds, re-pin the reviewed setup view, with browser tests.
- [x] 10.2 Show progress from a running job's output after the title of the package build and rebuild dialogs, and Close after a successful package build, with tests.
