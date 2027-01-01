## Why

Debug Tests fail a run whose own result is broken and leave one without a result incomplete, but many tests still read
done while their log says the reading is not valid: Not tested verdicts, a Sync render state other than the one the
variant names, a camera view the host.log does not show, a page that did not report its eye width, a stereo photo that
was not taken or is mono, a TensorRT run that fell back to CUDA. Others disagree on the same case: Hand appearance
failed the MR to VR fallback that Headset VR and MR reads incomplete, and a Tune comparison that stopped failed the
part run alone but only left a full run incomplete.

## What Changes

- A check can end naming the readings it took that are not valid readings of what it tests, each in a few words. The
  run then reads incomplete with those as its reason, unless a broken result fails it.
- The Present at the next refresh, Hand shake by speed, Camera view off and on, Sync, Eye width, Headset stereo photos,
  Turn wait, Tune, installed package and Render tests name theirs from the notes their logs already print.
- Hand appearance reads MR that fell back to VR as skipped, as Headset VR and MR does.
- A Render scale or Anti-aliasing change while running that did not reach the layer, a Tune comparison that stopped or
  whose sweep result file cannot be read, and a Wake wearer who saw the app no longer drawing fail the run.
- Scene detail and Camera view off and on report their Hand timeline readings, as every check that reads a timeline does.
- Designed fallbacks that are still valid readings stay done, and Quest connection steps that throw stay incomplete.

## Impact

Affects `debug-module` (the run's outcome and reason) and `pc-checks` (each check's findings and invalid readings). No
log line changes; a Tune sweep whose result file cannot be read now logs that it was not compared.
