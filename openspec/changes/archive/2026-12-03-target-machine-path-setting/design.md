# Design

## Context

See proposal.md for motivation. `portableHostConfig` in `package-content.ts` currently rejects absolute strings recursively before payload inventory. `resolvePackagerInputs` calls it early. Later `deliveryFindings` scans all staged files and reports absolute strings in `config.json` without knowledge of setting declarations.

`PluginSetting` already supports bounded scalar fields rendered by generic Settings. `settingFields` validates declarations separately for runtime `settings`, panel fields and service `config`. The panel already maps selected native providers to origin-qualified owners and passes source/dependency roots through `pluginPayloads`. `prepareDeliveryWithReviews` binds per-build verification contexts; native-source staging consumes that bridge too. Existing vendor review helpers implement platform-aware protected-root normalization and an independent author-root byte backstop.

## Goals / Non-Goals

**Goals:**
- Give an exact selected-provider text setting one consistent policy at early admission and final config scanning.
- Keep declaration provenance, protected roots and allowed value coupled to the same frozen build, not target-provided flags.
- Preserve existing target contracts, JSON bytes, empty/relative behavior and all unrelated gates.

**Non-Goals:**
- Reading, validating, copying, generating or provisioning the target file.
- New UI controls, dialogs, styles, Hands placement, preset fields or automatic settings migration.
- Permission for payload sources, launch arguments, URLs, credentials, arbitrary JSON, other files or other providers.
- Changing native file-reading behavior or adopting any private plugin in this public repository.

## Decisions

### 1. Annotate an existing text runtime setting

Add optional `targetMachinePath?: boolean` to `PluginSetting`, accepting a boolean only on `settings` entries of `type: "text"`; true grants the new semantics. Omitted/false keeps current behavior. Reject the annotation for panel-only fields, service `config`, and non-text fields. Preserve existing scalar/default bounds and generic rendering.

Example declaration: `{ "key": "calibrationPath", "label": "Calibration data path", "type": "text", "default": "", "targetMachinePath": true }`. It remains an ordinary global plugin Settings field, not a Hand profile value. This is additive metadata, not a new field type or picker. The marker cannot override credential-like key restrictions; path-related key restrictions can be relaxed only for the exact declared field, not descendants.

### 2. Derive a bounded policy from the actual selected owner

Resolve checked metadata from each selected provider's `pluginPayloads` owner/source root, retaining the panel's catalog-selected origin and provider ownership mapping. Do not look up a declaration by matching a setting key across plugins. Missing metadata/context means no permission; existing callers with portable settings keep working.

Create immutable entries identifying the owning plugin, concrete selected provider, direct JSON location `plugins.<provider>.<setting>`, and exact frozen string value. No dotted-key expansion, nested traversal or wildcard grant is supported. Preserve declaration bytes/digests and recheck through staging so changed metadata cannot silently authorize a later value. A catalog plugin supplying multiple providers grants only each selected provider's own declared direct field, never an unrelated provider or unselected owner.

### 3. Share author-root protection before admission

Collect repository, selected integration workspace, user profile, app/source/dependency/preparation roots, staging generation, work folder and package output roots before `portableHostConfig` runs. Make the actual workspace explicit where existing payload-root inference is insufficient. Reuse existing normalized protected-path matching and raw-byte author-root checks rather than creating a weaker prefix check. Include real root aliases when available without probing the target path itself.

Permit ordinary absolute drive, UNC and POSIX filesystem paths only for marked text scalars that pass these checks. File URLs, device namespaces, malformed/path-like option strings and other unsupported forms gain no new privilege. Preserve original spelling for the native consumer; normalize only for validation. Dot-segment traversal into author roots, case, separators and encoded equivalents remain refused. Relative and empty strings follow current behavior, including existing validation restrictions.

### 4. Bind final config permission to location and value

Pass the checked policy into early configuration inspection. At the final gate, bind a non-serializable internal context to the staged root, exact inventory/config hash and admitted location/value entries. Do not forward this authority in target options or portable metadata; do not combine it with supplier-file review approval.

For `config.json` only, parse bounded JSON and revalidate the exact declared nodes and protected-author checks. Evaluate ordinary author-path findings on a scan view with only those approved scalar nodes replaced by neutral values. Keep the original file/inventory hash and run branding, credential and protected-root checks on original content. This avoids global text replacement, accepting the same value in a different node, or skipping the entire config file. Missing, forged, changed or cross-build policy fails closed; raw gate calls without context keep their present behavior.

The shared native-source bridge must not accidentally inherit a file-wide waiver: when it carries the same admitted configuration, bind a fresh context to its final `config.json` and inventory, preserving strict source checks. No new exception applies to source code or other export files. Existing final artifact reconciliation still verifies exact installed configuration bytes; Desktop must not reconstruct a roles-only configuration.

### 5. Disclose external requirements without duplicating absolute paths

After admission, the existing job report emits a plain line naming provider, setting and exact value and stating that the package carries a target-machine path and the target must supply its file. No packaged notice, new dialog or runtime prompt is introduced. If a closure decision is recorded, it identifies the external setting without repeating the absolute value in `closure-summary.json`; only its declared config node receives path relief. Empty/relative values do not receive a new absolute-path warning.

### Alternatives rejected

- Global string allowlist or skipping `config.json`: also authorizes the same path in another setting and conceals unrelated leaks.
- Reusing supplier exceptions: target-machine settings are not independently pinned supplier bytes, so their authority and scope differ.
- Inferring permission from a key ending in Path: undeclared author paths would pass.
- Storing the value in Hands presets or adding another editor: contrary to the owner decision and unnecessary for generic Settings.

## Risks / Trade-offs

- [JSON escaping or repeated values broaden relief] -> Structural node matching plus exact value/hash binding; cover slash/backslash and repeated-value negatives through actual staging.
- [A declared target value hides an author path] -> Apply existing protected-root normalization and byte backstop before admission and again during config verification; test every root category and traversal variants.
- [Owner metadata changes mid-build or an origin collides] -> Use selected origin/ownership, frozen declaration digest and rechecks, with fail-closed missing/changed context tests.
- [Reporting duplicates a permitted value into a forbidden location] -> Full values only in the author-facing job log; portable summaries retain no absolute value.
- [Draft CI skips package suites] -> Keep the PR draft and use the existing CI workflow's explicit dispatch on the implementation branch to execute full control-panel and desktop-package suites; report asynchronously without waiting or claiming success prematurely.

## Migration Plan

Land the additive public contract and documentation before consumers opt in. Plugins adopt by adding the annotation to an existing runtime text field; no saved setting/preset rewrite is required. Existing plugins remain unchanged. Removing the annotation restores strict refusal of absolute values; older core versions reject unknown metadata rather than silently permitting paths.

## Validation

Use real `prepareDelivery`/staging fixtures for declared success; identical undeclared values, another plugin, nested/array/other JSON locations; author workspace/repository/profile/build roots; alternate spelling/traversal; empty/relative preservation; stale/forged permission; unchanged branding/credentials/integrity behavior. Check unchanged values through Desktop's installed config and both Embed modes. Extend native-source coverage only for the shared config/context boundary.

After approval, run focused declaration, staging/gate and Desktop tests locally, plus strict type/name checks where relevant. The existing CI Node lane runs complete control-panel and desktop-package suites on the pushed implementation head via explicit workflow dispatch, without marking the PR ready. No local repository-wide suite is planned, and no devices, private payloads or disposable servers are required.
