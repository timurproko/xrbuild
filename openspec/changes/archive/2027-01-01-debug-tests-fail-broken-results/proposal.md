## Why

A Debug Tests run read incomplete when the Recorder stored a photo or Hands take that then would not open again, the
same as a run that ended before it stored one, although the first is the product failing what the test asked. Other
tests did the same or worse: their logs marked a reading WRONG or answered no to the question the test exists for, and
the run still read done, because a run failed only when the check itself stopped with an error.

## What Changes

- A reading of a photo or take that was stored but did not open again, or of a hand timeline export the panel made
  ready that did not download, makes the run failed with a short reason such as `Hands take did not open again.`;
  one that was never stored still makes it incomplete.
- A check can end with findings of what it found broken in what it tested. Any finding makes the run failed, with the
  findings as its reason. The Render, Hands and Controllers, Eye width, Live Pointer and Input, Wake, Quest connection,
  Headset stereo photos, Turn wait and Tune tests give theirs from the verdicts their logs already print.
- A Stop press still reads stopped, and a thrown error still reads failed with its message.

## Impact

Affects `debug-module` (the run's outcome and reason) and `pc-checks` (each check's findings and the Hand timeline
reading, which gains whether the export opened). No log line changes; report.json gains the timeline's opened field.
