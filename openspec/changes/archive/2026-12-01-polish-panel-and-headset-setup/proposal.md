# Polish panel controls and dialogs, and guide Headset toolchain setup

## Why

Panel controls, dialogs and job feedback behaved inconsistently (hovers, disabled looks, delayed dropdowns, dialogs that
jumped or scrolled sideways), and the Headset platform could not be set up from the panel at all: its toolchain had to be
provisioned by hand. Headset builds also failed on test files in the embedded source.

## What changes

- One hover outline and one disabled look across panel controls; multi-select dropdowns update instantly.
- Job and setup dialogs share one layout: header, body and actions a fixed gap apart, a corner X that hides the dialog
  while the job keeps running, Cancel while running, Retry after a failure, no sideways scrolling.
- Build shows a "Headset setup" checklist (Java JDK, Android SDK, Gradle, packaging library). Each row installs a pinned,
  checksum-verified release after its license is accepted, into the plugin's own folder.
- Publish and Build keep their tabs and show "Locked until rebuild" while components are pending.
- Source exports, including the source embedded in Headset packages, leave out tests and bundled dependency READMEs.

## Impact

Control panel UI, the packager setup contract (optional per-step checklist), the Headset plugin, source payload rules.
