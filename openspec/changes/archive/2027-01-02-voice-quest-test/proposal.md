# Proposal

## Why

The Gift Workshop has only run on a desktop. Whether Voice Assistant's speech models and FunctionGemma load fast enough, fit in memory, run on WebGPU and leave a Quest 2 its 72 Hz frame budget is unknown, and so is what a wearer's own voice does in the headset.

## What Changes

- Add a Debug-only headset test, Voice Assistant on Quest 2, of at most five minutes, with two steps: an automatic one that needs nobody in the headset and a spoken one.
- The automatic step has the Gift Workshop measure itself on the Quest: load time of the speech models and of FunctionGemma, page memory after load, the device the model ran on, frame time median and 95th percentile idle, while listening and while the model reads a sentence, and the time from the end of a recorded clip to its result in English, Russian, Ukrainian, Polish and German. The test adds the Quest's free memory before, after load and after the app closes.
- The spoken step shows three phrases in the headset, asks the wearer to say them and records what was heard and what ran.
- Frame times are compared with 13.9 ms; reply times are reported without a bar; the test reports and never blocks.
- The panel gains a scoped report route an app page uses to answer a test that asked it to measure itself. An app no test asked reports nothing.
- Prerequisites list the test copy of the app, Voice Assistant's model files (downloaded in App > Models) and the connected Quest last.

## Capabilities

### Modified Capabilities

- `pc-checks`: the Voice Assistant on Quest 2 test.

## Impact

`tools/pc-checks` (test, parts, durations, build needs), the control panel (report route, Prerequisites row), Voice Assistant's measurement module and `docs/pc-checks.md`. Nothing changes for a run that no test asked to measure.
