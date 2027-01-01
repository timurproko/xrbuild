## Why

A Debug Test built, copied, transferred and installed its test app after Play, so the person put the headset on and then
waited for builds. The Embedded Headset package test also waited ten minutes off the head, and the folded Prerequisites
header counted rows before they were all read, showed rows that only informed, and counted an asleep Quest as ready.

## What Changes

- Everything a test builds, copies, transfers, installs or verifies is a Prerequisites row with its own button (Prepare,
  Build, Install, Verify, Set up), made ready before Play and reused while its app, sources, settings and Quest stay the
  same. Play reads the rows again quickly and goes straight to the test's first step.
- A step over Wi-Fi gets a Wi-Fi row with Set up, and a step over Wi-Fi alone ends on the Quest connected over Wi-Fi.
- Prerequisites lists only rows with a state; notes about what the person does during the test are gone.
- The folded header takes each badge's word and colour from its row, counts only rows that read Ready, and shows a count
  only once every row is read: the last known result at once, or Refreshing. Play waits for the new read. The reads run
  at once, and Headset setup is read again only when its files changed or a job ended.
- The Embedded Headset package test waits 3 minutes off the head, reads the page every 30 seconds, and saves what the
  Quest shows when the server stops. Every test's All steps is held to five minutes, with the tests still over it listed.

## Capabilities

### Modified Capabilities

- `debug-module`: Debug Test preparation and the Prerequisites rows and header.
- `pc-checks`: the embedded package check, its diagnostics and the five-minute limit.

## Impact

`tools/pc-checks` (parts, preparation, headset-package, durations, engine), the control panel's Debug Tests
(`debug-tests.ts`, `debug-test-preparation*.ts`, `debug-test-setup-reads.ts`, the Prerequisites UI), the embedded
server's stop log, `docs/pc-checks.md` and their tests.
