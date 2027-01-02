## Why

Live Pointer and Realistic models and Live Input already collect a reading window for each question, but a contradicted or unreadable answer can still leave the run looking complete. Use those question windows to distinguish what the page confirmed, contradicted or could not read.

## What changes

- Judge each answer in both tests using the evidence for that question alone. Fail the affected step and run on a contradiction; leave them incomplete when the answer cannot be confirmed.
- Ask short questions with Yes for the expected result and No otherwise. Offer Other only when neither answer fits and the page cannot tell what happened.
- Keep both All steps runs within five minutes from Play with prerequisites ready. Keep the two tests and their selectable steps separate.
- Leave Voice microphone unchanged: main already declares five log steps and its successful path ends on step five.

## Capabilities

### Modified capabilities

- `pc-checks`: question verdicts, wording and duration for the two live Pointer and Input tests.

## Impact

The shared live Pointer and Input runner, the diagnostic and report path as needed, and targeted engine and dialog coverage. No new test preparation or headset action beyond the two existing tests.
