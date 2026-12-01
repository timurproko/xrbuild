# Design

## Dialogs

One template for every progress and setup dialog: a flex column with one gap (`--xrb-dialog-gap`) between header, body
and actions; parts carry no margins of their own. The corner X hides the dialog and leaves its job running; the bottom
row holds only actions (Cancel while running, Retry or Restart afterwards) and is present from the first frame.
Subtitles are clamped with the full text as a tooltip; logs wrap anywhere, so no dialog scrolls sideways.

## Job list

Cards are reconciled in place by job id instead of rebuilt on every output line, so hovers, tooltips and each log's
scroll position survive streaming output.

## Packager setup checklist

`setupStatus()` may return `steps`, each `{id, label, state, detail?, installable?, termsUrl?}`, validated by the panel.
Setup opens a checklist; an installable step's Install is enabled by its license checkbox and runs
`setup({log, acceptTerms, step, signal})` as a cancellable job. The step's readiness is re-read from the packager
directly, because a step may change plugin configuration while its job still runs.

## Headset toolchain

Native tools go to `config/plugins/platform-headset/tools/`, and the packaging library alone to `toolchain/`, which the
build checks file by file. Downloads are pinned and verified by SHA-256; the library installs with `npm ci` from a
lockfile shipped in the plugin (checksums stored in hex, restored before install). A throwaway online Gradle build
fills a read-only dependency cache so real builds stay `--offline`. A full file check runs once and records a
size/time signature; status checks compare that signature instead of hashing every file.

## Source payload

Test folders, test and spec files and bundled dependencies' READMEs are left out of source payloads at the shared
payload rule, so Export and Headset packages behave the same.
