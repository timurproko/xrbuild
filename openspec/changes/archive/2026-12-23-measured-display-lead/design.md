## Context

The page predicts hands to `now + displayLatencyMs` (8 ms) at each draw. On the PC capture with Sync render with tracking
off, the browser painted each draw 15 to 22 ms after it ended, the host copied it, and the vblank that first showed the
copy came about 33 ms later. Sample to vblank was 44 to 60 ms. Eye poses are polled once per presented frame from the
display runtime's cached head pose, which a moving average smooths but nothing predicts.

## Goals / Non-Goals

**Goals:** predict hands and eyes to the time the frame lights the panel, measured live on every run; keep the hands'
late-pose window the same in page time; change nothing where no host measures.

**Non-goals:** the tracker's own latency before the pose reaches the host; the eye filter's own lag; the
correction-stage Smoothing layer's separate prediction setting; a GPU timestamp of scan-out.

## Decisions

- **Host side: copy to vblank from DXGI frame statistics.** After each page copy the host notes its time; the first
  page Present after it records the Present count; after every Present `GetFrameStatistics` gives the Present count the
  latest vblank showed and that vblank's QPC time. A matched pair is one delay. Black Presents and Presents without a new
  copy are never matched; a disjoint reading or a resize forgets unmatched Presents; a delay below 0 or over 500 ms is
  dropped. The median of the newest 64 delays is sent. This is the same sync time the hand timeline records, so the
  timeline's `sync-target` rows read the result directly.
- **One message after every presented frame, carrying the newest four copy times.** The channel keeps only the newest
  message per type for each client, so a page that reads late still sees every copy.
- **Page side: its share is sample to copy.** Each draw's sample time and draw end are kept. Its copy is the first copy
  at least 0.75 of the median frame interval after the draw ended when the browser's timer drives frames: on the PC the
  copy right after a draw still showed the previous draw (draws were painted 15.5 to 21.7 ms after they ended). When the
  host starts each frame itself, the first copy after the draw is taken. The share is the median of the newest 64.
- **Lead = share + copy-to-vblank + 8 ms of scan-out, at most 150 ms.** Until the host reports 8 delays and the page
  matched 8 draws, the app's `displayLatencyMs` (8 ms by default) is used. A WebXR session uses the headset's own
  prediction and no lead.
- **The hands' window moves by the lead beyond 8 ms.** `HandInput.displayLeadMs` sets the shift. Where the look-ahead
  starts to fade, where it stops and the ceiling (`maxPredictionCeilingMs`, 150 ms) all move by it; the coast fade of a
  hand missing from the newest pose, the grace expiry, the glide's last-draw check and `interpolate`'s draw time use the
  display time minus it. At a lead of 8 ms the output is the same as before.
- **Eyes: predicted on the page.** One-Euro filtering moves from each render to each new eye message, timed by its poll.
  A velocity low-passed at 4 Hz predicts each eye from its poll to the display time, at most 100 ms, scaled from none at
  5 cm/s to full at 10 cm/s so tracker noise never moves a still viewer's picture. Stale poses are not predicted.

## Risks / Trade-offs

- The 0.75-interval rule is measured at the browser's 60 Hz timer only; frames the host starts take the first copy,
  which the after-merge capture checks.
- Scan-out is a fixed 8 ms, not measured.
- A lead above the true delay overshoots stops; the hands' stop tests bound it at the default lead, and the 150 ms cap
  bounds it otherwise.
