# Temporary directory call-site inventory

Planning evidence from tracked source only; no system-temp or real-home enumeration/deletion.

Command: `git grep -n -E 'mkdtemp(Sync)?\(|os\.tmpdir\(|\btmpdir\(' -- packages tools embedded native`. At this revision: **471 matching source lines, 348 files; 331 test/fixture files and 17 production/tool files**. Line numbers describe this pre-implementation head and will move during migration. This lexical inventory is complete for those spellings, not an alias-aware security scan; the planned AST guard covers aliases/imports.

Every listed test/fixture allocation moves to the one public temporary-directory helper. Production generation/operation entries are individually classified in the design, not blindly redirected into test scratch.

| File | Matching source lines | Class |
| --- | --- | --- |
| `embedded/plugins/debug/test/module.test.ts` | 21, 23, 30 | test / fixture |
| `embedded/plugins/debug/test/native.test.ts` | 21 | test / fixture |
| `embedded/plugins/hand-recorder/test/browser.test.mjs` | 16 | test / fixture |
| `embedded/plugins/hand-recorder/test/capture-browser.test.mjs` | 16 | test / fixture |
| `embedded/plugins/hand-recorder/test/hands-capture.test.mjs` | 12 | test / fixture |
| `embedded/plugins/hand-recorder/test/library.test.mjs` | 13 | test / fixture |
| `embedded/plugins/hand-recorder/test/mouse-capture.fixture.mjs` | 12 | test / fixture |
| `embedded/plugins/hand-recorder/test/settings.test.mjs` | 12 | test / fixture |
| `embedded/plugins/hand-recorder/test/storage-fixtures.mjs` | 17 | test / fixture |
| `embedded/plugins/input-hands/samples/hand-tracking/test/state-ownership.test.ts` | 14 | test / fixture |
| `embedded/plugins/input-hands/test/browser-fixture.ts` | 12 | test / fixture |
| `embedded/plugins/input-hands/test/calibration-page.test.ts` | 13, 16 | test / fixture |
| `embedded/plugins/input-hands/test/calibration-preferences.test.ts` | 12, 14 | test / fixture |
| `embedded/plugins/input-hands/test/calibration-prerequisites.test.ts` | 15, 16 | test / fixture |
| `embedded/plugins/platform-headset/packager/test/apk-assets.test.mjs` | 13 | test / fixture |
| `embedded/plugins/platform-headset/packager/test/apk-signing.test.mjs` | 11 | test / fixture |
| `embedded/plugins/platform-headset/packager/test/core-pipeline.test.ts` | 19 | test / fixture |
| `embedded/plugins/platform-headset/packager/test/headset.test.mjs` | 16 | test / fixture |
| `embedded/plugins/platform-headset/packager/test/identity-lifecycle.test.mjs` | 10 | test / fixture |
| `embedded/plugins/platform-headset/packager/test/install.test.mjs` | 10 | test / fixture |
| `embedded/plugins/platform-headset/packager/test/launch-contract.test.mjs` | 35, 69 | test / fixture |
| `embedded/plugins/platform-headset/packager/test/private-storage.test.mjs` | 9 | test / fixture |
| `embedded/plugins/platform-headset/packager/test/run-declaration.test.mjs` | 28 | test / fixture |
| `embedded/plugins/platform-headset/packager/test/signing-ignore.test.mjs` | 10 | test / fixture |
| `embedded/plugins/publisher-azure/test/app-version.test.mjs` | 10 | test / fixture |
| `embedded/plugins/publisher-azure/test/publisher.test.mjs` | 14 | test / fixture |
| `embedded/plugins/publisher-webxr/test/context.test.mjs` | 19 | test / fixture |
| `embedded/plugins/publisher-webxr/test/fixture.mjs` | 17 | test / fixture |
| `embedded/plugins/publisher-webxr/test/legacy-local.test.mjs` | 10 | test / fixture |
| `embedded/projects/archive/hello-cube/test/build.test.mjs` | 14 | test / fixture |
| `embedded/projects/core/launcher/test/build.test.mjs` | 15, 46 | test / fixture |
| `embedded/projects/core/launcher/test/cross-app.test.mjs` | 12 | test / fixture |
| `embedded/projects/core/launcher/test/template-components.test.mjs` | 16 | test / fixture |
| `embedded/projects/core/ui-kit/test/build.test.mjs` | 14 | test / fixture |
| `embedded/projects/core/ui-kit/test/layout.test.mjs` | 21 | test / fixture |
| `native/prerequisite-tests/dialog-help.fixture.mjs` | 18 | test / fixture |
| `packages/control-panel/src/build-pipeline.ts` | 140 | production / tool: explicit lifetime audit |
| `packages/control-panel/src/desktop-installer.ts` | 55 | production / tool: explicit lifetime audit |
| `packages/control-panel/src/embedded-inputs.ts` | 306 | production / tool: explicit lifetime audit |
| `packages/control-panel/src/embedded-project-output.ts` | 34 | production / tool: explicit lifetime audit |
| `packages/control-panel/src/host-build.ts` | 582 | production / tool: explicit lifetime audit |
| `packages/control-panel/src/hosted-artifact.ts` | 112 | production / tool: explicit lifetime audit |
| `packages/control-panel/src/native-dependencies.ts` | 105 | production / tool: explicit lifetime audit |
| `packages/control-panel/src/panel.ts` | 140, 1367, 2221, 2431, 2437 | production / tool: explicit lifetime audit |
| `packages/control-panel/src/plugin-config.ts` | 65, 125 | production / tool: explicit lifetime audit |
| `packages/control-panel/src/project-build.ts` | 139 | production / tool: explicit lifetime audit |
| `packages/control-panel/src/source-export.ts` | 14 | production / tool: explicit lifetime audit |
| `packages/control-panel/src/source-staging.ts` | 173 | production / tool: explicit lifetime audit |
| `packages/control-panel/src/update-checkout.ts` | 330 | production / tool: explicit lifetime audit |
| `packages/control-panel/src/workspace.ts` | 114 | production / tool: explicit lifetime audit |
| `packages/control-panel/test/activity-log.test.ts` | 51 | test / fixture |
| `packages/control-panel/test/app-debug-panel-browser.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/app-hand-presets-live.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/app-hand-presets-runtime.test.ts` | 16 | test / fixture |
| `packages/control-panel/test/app-manifest.test.ts` | 9 | test / fixture |
| `packages/control-panel/test/app-migration-conservative.test.ts` | 14 | test / fixture |
| `packages/control-panel/test/app-migration.test.ts` | 26 | test / fixture |
| `packages/control-panel/test/app-panel-load-browser.test.ts` | 14 | test / fixture |
| `packages/control-panel/test/app-scope.test.ts` | 22 | test / fixture |
| `packages/control-panel/test/app-version.test.ts` | 30 | test / fixture |
| `packages/control-panel/test/apps-hands-label-browser.test.ts` | 16, 56 | test / fixture |
| `packages/control-panel/test/ask-dialog-browser.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/browser-build.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/browser-fixture.ts` | 12 | test / fixture |
| `packages/control-panel/test/build-pipeline.test.ts` | 15 | test / fixture |
| `packages/control-panel/test/build-state-directory.test.ts` | 11 | test / fixture |
| `packages/control-panel/test/cache-maintenance.test.ts` | 19 | test / fixture |
| `packages/control-panel/test/calibration-bridge-build.test.ts` | 18 | test / fixture |
| `packages/control-panel/test/calibration-notices-browser.test.ts` | 27 | test / fixture |
| `packages/control-panel/test/calibration-page.test.ts` | 16 | test / fixture |
| `packages/control-panel/test/calibration-polish-browser.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/calibration-prerequisites.test.ts` | 10 | test / fixture |
| `packages/control-panel/test/calibration-retry-browser.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/calibration-storage.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/component-build-inputs.test.ts` | 11 | test / fixture |
| `packages/control-panel/test/component-install-real.test.ts` | 44 | test / fixture |
| `packages/control-panel/test/component-scope.test.ts` | 26 | test / fixture |
| `packages/control-panel/test/component-settings.fixture.ts` | 11 | test / fixture |
| `packages/control-panel/test/console-browser.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/controller-mapping-browser.test.ts` | 14 | test / fixture |
| `packages/control-panel/test/controller-mapping-document.test.ts` | 26 | test / fixture |
| `packages/control-panel/test/controller-mappings-state.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/controller-models.test.ts` | 26, 97, 112 | test / fixture |
| `packages/control-panel/test/debug-background-browser.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/debug-module.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/debug-overlay-package.test.ts` | 48 | test / fixture |
| `packages/control-panel/test/debug-overlay-run.test.ts` | 16 | test / fixture |
| `packages/control-panel/test/debug-overlay-settings.test.ts` | 57 | test / fixture |
| `packages/control-panel/test/debug-plugin-topics.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/debug-session.test.ts` | 78 | test / fixture |
| `packages/control-panel/test/delivered-input-launch.test.ts` | 11 | test / fixture |
| `packages/control-panel/test/delivered-input-native.fixture.ts` | 21 | test / fixture |
| `packages/control-panel/test/delivery-dependency-setup.test.ts` | 20 | test / fixture |
| `packages/control-panel/test/delivery-gates.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/delivery-prerequisites.test.ts` | 14 | test / fixture |
| `packages/control-panel/test/delivery-report.test.ts` | 18 | test / fixture |
| `packages/control-panel/test/delivery-runtime-setup.test.ts` | 36 | test / fixture |
| `packages/control-panel/test/design-gallery-browser.test.ts` | 14 | test / fixture |
| `packages/control-panel/test/design-scrollbars-browser.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/desktop-installer.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/desktop-setup.test.ts` | 17 | test / fixture |
| `packages/control-panel/test/dev-embedded-state.test.ts` | 15 | test / fixture |
| `packages/control-panel/test/dev-launch.test.ts` | 14 | test / fixture |
| `packages/control-panel/test/dev-panel-reload-browser.test.ts` | 15 | test / fixture |
| `packages/control-panel/test/dev-panel-reload.test.ts` | 16 | test / fixture |
| `packages/control-panel/test/dev-snapshot-update-browser.test.ts` | 17 | test / fixture |
| `packages/control-panel/test/dev-workspace.test.ts` | 21, 375 | test / fixture |
| `packages/control-panel/test/embedded-package-store.test.ts` | 21 | test / fixture |
| `packages/control-panel/test/embedded-project-workflows.test.ts` | 26 | test / fixture |
| `packages/control-panel/test/embedded-projects.test.ts` | 32 | test / fixture |
| `packages/control-panel/test/embedded-recipe.test.ts` | 56 | test / fixture |
| `packages/control-panel/test/embedded-workflows.fixture.ts` | 18 | test / fixture |
| `packages/control-panel/test/embedded-workspace.test.ts` | 18 | test / fixture |
| `packages/control-panel/test/env.test.ts` | 17, 102, 116 | test / fixture |
| `packages/control-panel/test/extension-catalog.test.ts` | 25 | test / fixture |
| `packages/control-panel/test/field-focus-ring-browser.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/fixtures/mesh-motion-wall-bench.ts` | 22 | test / fixture |
| `packages/control-panel/test/hand-acquisition.test.ts` | 58, 80 | test / fixture |
| `packages/control-panel/test/hand-adjustments-browser.test.ts` | 18 | test / fixture |
| `packages/control-panel/test/hand-adjustments-layout-browser.test.ts` | 26 | test / fixture |
| `packages/control-panel/test/hand-adjustments-menu-browser.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/hand-adjustments.test.ts` | 12, 40 | test / fixture |
| `packages/control-panel/test/hand-context-discovery.test.ts` | 17 | test / fixture |
| `packages/control-panel/test/hand-correction-browser.test.ts` | 16, 45 | test / fixture |
| `packages/control-panel/test/hand-correction-live.test.ts` | 22 | test / fixture |
| `packages/control-panel/test/hand-correction-plugins.test.ts` | 16 | test / fixture |
| `packages/control-panel/test/hand-input-normalization.test.ts` | 27 | test / fixture |
| `packages/control-panel/test/hand-mesh-api.test.ts` | 23 | test / fixture |
| `packages/control-panel/test/hand-mesh-browser.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/hand-mesh-context.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/hand-mesh-plugins.test.ts` | 18 | test / fixture |
| `packages/control-panel/test/hand-mesh-run.test.ts` | 96 | test / fixture |
| `packages/control-panel/test/hand-mesh-runtime.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/hand-mesh-setup.test.ts` | 25, 82, 115 | test / fixture |
| `packages/control-panel/test/hand-mesh-state.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/hand-package-support-browser.test.ts` | 15 | test / fixture |
| `packages/control-panel/test/hand-package-support.test.ts` | 55 | test / fixture |
| `packages/control-panel/test/hand-presets-editor.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/hand-presets-safety-browser.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/hand-profile-app.test.ts` | 36 | test / fixture |
| `packages/control-panel/test/hand-profile-delivery.test.ts` | 32 | test / fixture |
| `packages/control-panel/test/hand-review-regressions.test.ts` | 18 | test / fixture |
| `packages/control-panel/test/hand-runtime.test.ts` | 15, 52 | test / fixture |
| `packages/control-panel/test/hand-session-browser.test.ts` | 15 | test / fixture |
| `packages/control-panel/test/hand-session-lifecycle.test.ts` | 64 | test / fixture |
| `packages/control-panel/test/hand-session-mesh-browser.test.ts` | 19, 49 | test / fixture |
| `packages/control-panel/test/hand-session-mesh.test.ts` | 22 | test / fixture |
| `packages/control-panel/test/hand-session-postprocessing-controls-browser.test.ts` | 17 | test / fixture |
| `packages/control-panel/test/hand-session-profile.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/hand-session-selection.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/hands-apply-ordering.test.ts` | 16 | test / fixture |
| `packages/control-panel/test/hands-autosave-browser.test.ts` | 18 | test / fixture |
| `packages/control-panel/test/hands-interaction-clock-browser.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/hands-live-page.test.ts` | 15 | test / fixture |
| `packages/control-panel/test/hands-live-tuning-browser.test.ts` | 20 | test / fixture |
| `packages/control-panel/test/hands-module.test.ts` | 20 | test / fixture |
| `packages/control-panel/test/hands-monitor-removal.test.ts` | 25 | test / fixture |
| `packages/control-panel/test/hands-native-ack.test.ts` | 14 | test / fixture |
| `packages/control-panel/test/hands-page.test.ts` | 95 | test / fixture |
| `packages/control-panel/test/hands-picker-browser.test.ts` | 18 | test / fixture |
| `packages/control-panel/test/hands-presets-state.test.ts` | 14 | test / fixture |
| `packages/control-panel/test/hands-recorded-input.test.ts` | 19 | test / fixture |
| `packages/control-panel/test/hands-review-browser.test.ts` | 16 | test / fixture |
| `packages/control-panel/test/hands-run-overrides.test.ts` | 29 | test / fixture |
| `packages/control-panel/test/hands-sdk.test.ts` | 10 | test / fixture |
| `packages/control-panel/test/hands-slow-read-browser.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/hands-state.test.ts` | 11 | test / fixture |
| `packages/control-panel/test/hands-tab-action-browser.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/hands-tools.test.ts` | 11, 12, 35, 36 | test / fixture |
| `packages/control-panel/test/hands-view-browser.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/header-rates.test.ts` | 28 | test / fixture |
| `packages/control-panel/test/headset-input.test.ts` | 44, 87 | test / fixture |
| `packages/control-panel/test/headset-inputs-browser.test.ts` | 14 | test / fixture |
| `packages/control-panel/test/headset-publication-browser.test.ts` | 20 | test / fixture |
| `packages/control-panel/test/headset-publication.test.ts` | 28, 29 | test / fixture |
| `packages/control-panel/test/headset-run-presets.test.ts` | 24, 53, 92, 129 | test / fixture |
| `packages/control-panel/test/helpers/mesh-process-fixture.ts` | 9 | test / fixture |
| `packages/control-panel/test/helpers/update-fixture.ts` | 15 | test / fixture |
| `packages/control-panel/test/host-build-lock.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/host-build.test.ts` | 9, 10 | test / fixture |
| `packages/control-panel/test/host-locales.test.ts` | 10 | test / fixture |
| `packages/control-panel/test/host-runner.test.ts` | 52, 98, 105, 158, 189, 209, 236, 260, 267, 290 | test / fixture |
| `packages/control-panel/test/host-runtime-reuse.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/host-start-cleanup.test.ts` | 16 | test / fixture |
| `packages/control-panel/test/hosted-artifact.test.ts` | 15 | test / fixture |
| `packages/control-panel/test/independent-view-browser.test.ts` | 20 | test / fixture |
| `packages/control-panel/test/job-log-browser.test.ts` | 11 | test / fixture |
| `packages/control-panel/test/jobs-scrollbars-browser.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/launcher-catalog-browser.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/launcher-icons-browser.test.ts` | 22 | test / fixture |
| `packages/control-panel/test/layout.test.ts` | 25 | test / fixture |
| `packages/control-panel/test/live-debug-overlay.test.ts` | 84 | test / fixture |
| `packages/control-panel/test/local-publish-browser.test.ts` | 21 | test / fixture |
| `packages/control-panel/test/log-follow-browser.test.ts` | 12, 54 | test / fixture |
| `packages/control-panel/test/managed-recorded-input.test.ts` | 24 | test / fixture |
| `packages/control-panel/test/menu-over-scrollbar-browser.test.ts` | 14 | test / fixture |
| `packages/control-panel/test/native-build.fixture.ts` | 18 | test / fixture |
| `packages/control-panel/test/native-dependencies.test.ts` | 16 | test / fixture |
| `packages/control-panel/test/native-origins.test.ts` | 22 | test / fixture |
| `packages/control-panel/test/native-package.fixture.ts` | 24, 25 | test / fixture |
| `packages/control-panel/test/navigation-paint-browser.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/navigation-server.test.ts` | 35, 55, 70, 86, 114, 130, 144 | test / fixture |
| `packages/control-panel/test/navigation.test.ts` | 23, 27 | test / fixture |
| `packages/control-panel/test/open-folder-fast.test.ts` | 11 | test / fixture |
| `packages/control-panel/test/owned-lock.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/package-build-click-browser.test.ts` | 13, 62 | test / fixture |
| `packages/control-panel/test/package-build-speed.test.ts` | 19 | test / fixture |
| `packages/control-panel/test/package-embed-browser.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/package-embed-busy-browser.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/package-embed.test.ts` | 111 | test / fixture |
| `packages/control-panel/test/package-fullscreen-browser.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/package-graph.test.ts` | 11, 33, 68 | test / fixture |
| `packages/control-panel/test/package-list-browser.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/package-progress-browser.test.ts` | 14 | test / fixture |
| `packages/control-panel/test/package-run-parity.test.ts` | 17 | test / fixture |
| `packages/control-panel/test/package-setup-recheck-browser.test.ts` | 16 | test / fixture |
| `packages/control-panel/test/package-staging.test.ts` | 16 | test / fixture |
| `packages/control-panel/test/package-version-dialog-browser.test.ts` | 17 | test / fixture |
| `packages/control-panel/test/package-version-field-browser.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/package-watch.test.ts` | 10 | test / fixture |
| `packages/control-panel/test/packaged-mesh-sdk.fixture.ts` | 28 | test / fixture |
| `packages/control-panel/test/packaged-postprocessing.test.ts` | 19 | test / fixture |
| `packages/control-panel/test/packagers.test.ts` | 69, 70, 634 | test / fixture |
| `packages/control-panel/test/packages.test.ts` | 9, 53 | test / fixture |
| `packages/control-panel/test/page-bottom-space-browser.test.ts` | 11 | test / fixture |
| `packages/control-panel/test/page-identity.test.ts` | 25 | test / fixture |
| `packages/control-panel/test/page-loading-browser.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/panel-extensions-browser.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/panel-extensions.test.ts` | 14 | test / fixture |
| `packages/control-panel/test/panel-freshness.test.ts` | 17, 45 | test / fixture |
| `packages/control-panel/test/platform-capabilities.test.ts` | 23 | test / fixture |
| `packages/control-panel/test/platform-switch-browser.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/platform-targets.test.ts` | 16 | test / fixture |
| `packages/control-panel/test/plugin-api-context.test.ts` | 19 | test / fixture |
| `packages/control-panel/test/plugin-choice-config.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/plugin-config-settings.test.ts` | 17 | test / fixture |
| `packages/control-panel/test/plugin-discovery-dependencies.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/plugin-manager.test.ts` | 11, 111, 121, 138, 144, 167, 184, 222 | test / fixture |
| `packages/control-panel/test/plugin-payload.test.ts` | 10 | test / fixture |
| `packages/control-panel/test/plugin-presentation-browser.test.ts` | 15 | test / fixture |
| `packages/control-panel/test/plugin-sources.test.ts` | 23 | test / fixture |
| `packages/control-panel/test/portable-desktop.fixture.ts` | 23 | test / fixture |
| `packages/control-panel/test/portable-native.test.ts` | 21 | test / fixture |
| `packages/control-panel/test/portable-runtime.test.ts` | 16 | test / fixture |
| `packages/control-panel/test/portable-verifier.test.ts` | 39 | test / fixture |
| `packages/control-panel/test/prerequisite-built-package.fixture.ts` | 98 | test / fixture |
| `packages/control-panel/test/prerequisite-native.fixture.ts` | 21 | test / fixture |
| `packages/control-panel/test/prerequisite-package.fixture.ts` | 16 | test / fixture |
| `packages/control-panel/test/prerequisite-producer.test.ts` | 14, 46 | test / fixture |
| `packages/control-panel/test/preset-icons-browser.test.ts` | 14 | test / fixture |
| `packages/control-panel/test/preset-menu-instant-browser.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/preview-notices-browser.test.ts` | 79, 140 | test / fixture |
| `packages/control-panel/test/preview-shell-browser.test.ts` | 16 | test / fixture |
| `packages/control-panel/test/project-icons-browser.test.ts` | 16 | test / fixture |
| `packages/control-panel/test/project-icons.test.ts` | 13, 28, 46 | test / fixture |
| `packages/control-panel/test/project-provider-settings.test.ts` | 16 | test / fixture |
| `packages/control-panel/test/projects.test.ts` | 105 | test / fixture |
| `packages/control-panel/test/public-build.fixture.ts` | 83, 156, 177 | test / fixture |
| `packages/control-panel/test/publication-field-fonts-browser.test.ts` | 11 | test / fixture |
| `packages/control-panel/test/publication-live-section-browser.test.ts` | 18 | test / fixture |
| `packages/control-panel/test/publication-releases-browser.test.ts` | 14 | test / fixture |
| `packages/control-panel/test/publication-releases.test.ts` | 61 | test / fixture |
| `packages/control-panel/test/publication-ui-browser.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/publication.test.ts` | 9 | test / fixture |
| `packages/control-panel/test/publish-ends-visibly-browser.test.ts` | 14 | test / fixture |
| `packages/control-panel/test/published-app-version.test.ts` | 38 | test / fixture |
| `packages/control-panel/test/published-mesh-cef.fixture.ts` | 36 | test / fixture |
| `packages/control-panel/test/publisher-account.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/publisher-configuration.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/python-env.test.ts` | 25, 55, 91, 123 | test / fixture |
| `packages/control-panel/test/raw-hand-publications.test.ts` | 101 | test / fixture |
| `packages/control-panel/test/rebuild-dev-cache.test.ts` | 12, 31 | test / fixture |
| `packages/control-panel/test/rebuild-equivalence.test.ts` | 85 | test / fixture |
| `packages/control-panel/test/rebuild-restart-browser.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/rebuild-restart.test.ts` | 12, 39 | test / fixture |
| `packages/control-panel/test/rebuild-scope.test.ts` | 37 | test / fixture |
| `packages/control-panel/test/recorded-input-cef.fixture.ts` | 37, 747 | test / fixture |
| `packages/control-panel/test/recorded-input-launch.test.ts` | 11 | test / fixture |
| `packages/control-panel/test/recorded-input.test.ts` | 19 | test / fixture |
| `packages/control-panel/test/recorder-playback-browser.test.ts` | 18 | test / fixture |
| `packages/control-panel/test/recorder-playback.test.ts` | 25 | test / fixture |
| `packages/control-panel/test/remote-updates-browser.test.ts` | 11 | test / fixture |
| `packages/control-panel/test/restart-browser.test.ts` | 18, 45, 72 | test / fixture |
| `packages/control-panel/test/run-dock-browser.test.ts` | 11 | test / fixture |
| `packages/control-panel/test/run-header-layout-browser.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/run-presets-state.test.ts` | 10, 40, 64 | test / fixture |
| `packages/control-panel/test/run-stats-settle-browser.test.ts` | 11 | test / fixture |
| `packages/control-panel/test/run-unavailable-display-browser.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/runtime-mirror.test.ts` | 19, 20 | test / fixture |
| `packages/control-panel/test/runtime-payload-provenance.test.ts` | 14 | test / fixture |
| `packages/control-panel/test/server.test.ts` | 59, 79, 85, 111, 121, 502, 538, 539, 560, 680, 718, 849, 924, 952, 953 | test / fixture |
| `packages/control-panel/test/service-artifacts.test.ts` | 18 | test / fixture |
| `packages/control-panel/test/session-closed-browser.test.ts` | 19 | test / fixture |
| `packages/control-panel/test/settings-group-divider-browser.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/settings-run-lock-browser.test.ts` | 11 | test / fixture |
| `packages/control-panel/test/settings-save-browser.test.ts` | 11, 35 | test / fixture |
| `packages/control-panel/test/setup-help.test.ts` | 57 | test / fixture |
| `packages/control-panel/test/shared-ui-controls-browser.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/shell-ui-browser.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/sidebar-sections-browser.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/sidebar-tabs-browser.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/signing-hardlinks.test.ts` | 19 | test / fixture |
| `packages/control-panel/test/source-export-ui-browser.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/source-export.test.ts` | 27 | test / fixture |
| `packages/control-panel/test/source-inputs.test.ts` | 10, 66, 84, 101 | test / fixture |
| `packages/control-panel/test/status-bar-browser.test.ts` | 11 | test / fixture |
| `packages/control-panel/test/status-bar-rebuild-browser.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/tab-style-browser.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/tabs-hover-browser.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/target-access.test.ts` | 11 | test / fixture |
| `packages/control-panel/test/target-machine-paths.test.ts` | 23 | test / fixture |
| `packages/control-panel/test/target-path-declaration.test.ts` | 9, 11 | test / fixture |
| `packages/control-panel/test/target-tools.test.ts` | 10 | test / fixture |
| `packages/control-panel/test/tool-recovery-browser.test.ts` | 17, 55 | test / fixture |
| `packages/control-panel/test/tool-recovery.test.ts` | 90 | test / fixture |
| `packages/control-panel/test/update-followup.test.ts` | 10 | test / fixture |
| `packages/control-panel/test/update-tool-selection.test.ts` | 14, 24 | test / fixture |
| `packages/control-panel/test/vendor-review.fixture.ts` | 9, 11 | test / fixture |
| `packages/control-panel/test/vendored-staging.test.ts` | 13 | test / fixture |
| `packages/control-panel/test/view-job-navigation-browser.test.ts` | 12 | test / fixture |
| `packages/control-panel/test/workflow-reentry-browser.test.ts` | 11 | test / fixture |
| `packages/control-panel/test/workflow-ui-browser.test.ts` | 28 | test / fixture |
| `packages/control-panel/test/workspace-onboarding.test.ts` | 16 | test / fixture |
| `packages/control-panel/test/workspace.test.ts` | 13, 78 | test / fixture |
| `packages/control-panel/test/zip-stored.test.ts` | 18 | test / fixture |
| `packages/control-panel/test/zip-writer.test.ts` | 17 | test / fixture |
| `packages/desktop-package/src/packager.ts` | 19, 118 | production / tool: explicit lifetime audit |
| `packages/desktop-package/test/content.test.ts` | 16 | test / fixture |
| `packages/desktop-package/test/packager.test.ts` | 17, 48, 67 | test / fixture |
| `packages/plugin-api/test/paths.test.ts` | 13 | test / fixture |
| `packages/sdk/test/icon-object.test.ts` | 92 | test / fixture |
| `packages/sdk/test/new-project-hands.test.ts` | 24 | test / fixture |
| `packages/sdk/test/stability-bench.test.ts` | 16 | test / fixture |
| `packages/ui-kit/test/jsx-runtime.test.ts` | 25 | test / fixture |
| `tools/fetch-deps/fetch-deps.mjs` | 115 | production / tool: explicit lifetime audit |
| `tools/fetch-deps/fetch-deps.test.mjs` | 10, 26, 39, 58, 124, 125, 147, 165 | test / fixture |
| `tools/fetch-deps/native-deps.test.mjs` | 12, 115 | test / fixture |
| `tools/fetch-deps/verify-workspace.test.mjs` | 12 | test / fixture |
| `tools/module-boundaries/scan.test.mjs` | 14 | test / fixture |
| `tools/name-guard/name-guard.test.mjs` | 41, 98 | test / fixture |
| `tools/panel-bootstrap/test/fixture.mjs` | 8 | test / fixture |
| `tools/pr-automation/nightly-triage.test.mjs` | 74 | test / fixture |
| `tools/preview-readme/preview-readme.mjs` | 24 | production / tool: explicit lifetime audit |
| `tools/public-history/audit.test.mjs` | 16 | test / fixture |
| `tools/public-history/boundary.test.mjs` | 12 | test / fixture |
| `tools/vendored/vendored.test.mjs` | 143 | test / fixture |
| `tools/worktree/repository-task.test.mjs` | 11 | test / fixture |
| `tools/worktree/worktree.test.mjs` | 20, 42, 59, 73, 79, 115 | test / fixture |

## Historical family evidence

`git grep -n -E "mkdtemp|tmpdir" c4071fb2^ -- tools/pr-automation` finds `tools/pr-automation/finalize.test.mjs:18`: `fs.mkdtempSync(path.join(os.tmpdir(), 'finalize-'))`. That file left the current tree when shared delivery was adopted in commit `c4071fb2`; do not pretend a current xrbuild test creates it. Workflow-owned test setup is fixed by the workflow owner. Its exact old prefix and Node six-character suffix may participate only in the explicitly authorized one-time migration with the same liveness/containment checks.

## Exact xrb allocation prefixes found in current source

- `xrb-azure-`
- `xrb-browser-build-`
- `xrb-default-off-`
- `xrb-default-update-`
- `xrb-dev-home-`
- `xrb-disabled-fallback-`
- `xrb-followup-`
- `xrb-hidden-plugin-`
- `xrb-host-locales-`
- `xrb-mesh-input-`
- `xrb-mesh-setup-`
- `xrb-mesh-stale-`
- `xrb-packager-manager-`
- `xrb-plugin-in-use-`
- `xrb-plugin-manager-`
- `xrb-post-processing-manager-`
- `xrb-pub-`
- `xrb-py-progress-`
- `xrb-python-`
- `xrb-python-home-`
- `xrb-python-runtime-`
- `xrb-ws-`

A survey aggregate `xrb*` is not a deletion pattern. Only source-proven literal prefixes plus their exact generated suffix are candidates; exclude fixed names, unknown content, links, Git/KEEP/private state and live/uncertain owners.
