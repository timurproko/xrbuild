## Context

The native host draws the page offscreen at device scale 1, so Windows display scaling plays no part. Its page is one
eye wide in 2D and two eyes wide in 3D, with each eye the display's own eye size, and the video recorder records the
whole page in 2D and its left half in 3D. The run state's status line gives `eyeW` and `eyeH` from the page's drawing
size, which is the eye size times Render scale and, with Eye width Panel, the share of the eye the window shows. The
Recorder video test used that drawing size as the clip's expected size, so any Render scale below 100% or Eye width
Panel failed every correct clip. Just after a 2D/3D switch the status line can still give the previous mode's drawing
size, which also made 3D read as "did not hold".

## Goals / Non-Goals

**Goals:**

- Compare each clip with the picture the host presents and records.
- Say a repeated cause once in a failed run's reason, with every fault kept in Output.
- Count the Recorder video steps against their real total.

**Non-Goals:**

- Changing what the recorder stores: a clip keeps the page's full size.
- Reading which eye a Desktop 3D clip holds, which the Station marker alone proves today.
- The app-end clip's uneven cadence and far seek, which have another cause.

## Decisions

- The host already logs its page at start (`page …, view WxH (side by side|mono)`), after a switch
  (`view -> 3D (side by side)|2D (mono): page WxH`) and after a mono window resize (`window resized: page WxH`). The
  panel reads those lines into the run state's `page`, so no host change is needed and the value follows the host.
- The test reads `page` from the run state for both readiness (the page is in the mode asked) and the expected clip
  size (whole page in 2D, left half in 3D). The drawn size stays in the page rate line as a reading.
- The reason groups faults written as `Subject part: cause` whose subject and cause are the same, such as
  `Video h264 2D, hevc 2D, resize: coded 1920x1080, not the display's 720x810.` Faults with another subject or cause
  stay as they are, so checks whose faults name different things read as before. When grouping shortens the reason,
  each fault is logged to Output.
- The Recorder video step total comes from the same format list the check loops over.

## Risks / Trade-offs

- A host that logs no page line leaves `page` null: the test then waits for the mode as it does for any unready state
  and reports it as not holding, rather than comparing with a guessed size.
