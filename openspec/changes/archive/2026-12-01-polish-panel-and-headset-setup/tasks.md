# Tasks

## 1. Panel controls share one hover outline and disabled look, and dropdowns respond at once

- [x] 1.1 Unify hover outlines, disabled field styles, the Logs tab name and instant multi-select dropdown feedback; verify with the design-system and column-layout tests.

## 2. Job and setup dialogs share one layout with a corner close, Cancel while running and no sideways scroll

- [x] 2.1 Apply one dialog spacing template, corner X, Cancel-only running actions, clamped subtitles and in-place job card updates; verify with the rebuild-dialog, desktop-setup and publication UI tests.

## 3. Headset setup installs Java JDK, Android SDK, Gradle and the packaging library from a checklist

- [x] 3.1 Add the optional setup checklist to the packager contract and the panel, and pinned checksum-verified installers with license acceptance and cancellation to the Headset plugin; verify with the packagers and Headset install tests.

## 4. Publish and Build show Locked until rebuild while components are pending

- [x] 4.1 Keep Publish and Build tabs visible, lock their content and offer Rebuild from a toast while components are pending; verify with the workflow UI tests.

## 5. Source exports leave out tests and bundled dependency READMEs

- [x] 5.1 Omit test folders, test and spec files and bundled dependency READMEs from source payloads, and keep pnpm store dependencies in development snapshots; verify with the source payload and dev-workspace tests.
