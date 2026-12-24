## Context

The page samples the hand source at its draw time plus the display lead. With Smoothing on, the hand source asks the
Smoothing module for the joints at that time, and the module predicted from each capture by at most its Prediction setting
(0 to 50 ms). That limit was chosen when the page looked 8 ms ahead, so it covered the pose's age at the draw plus 8 ms.
The hand filter glides each new pose's correction in from the newest draw: over one capture interval, or three at tracking
50 fps and above. It skips that glide for a layer that owns smoothing, so Smoothing showed each new pose at once.

## Goals / Non-Goals

**Goals:** with Smoothing on, predict hands to the measured display lead, the longer limit changing nothing where the
lead is the default 8 ms; with Smoothing on, a moving hand advances as evenly as with Smoothing off.

**Non-goals:** making Smoothing's limit follow the measured tracker delay as the SDK's late-pose window does; a fade at the
limit; any change for Smoothing off; changing the filter's glide.

## Decisions

- **The lead travels on the sample request.** `CorrectionSampleRequest.displayLeadMs` says how far `samplePageMs` lies past
  the page's draw. Only the stage of an owns-smoothing module sends it; a runtime that sends none means 8 ms, so other
  modules and older runtimes keep working. The module, not the stage, decides what to do with it, because only the module
  knows what its own limit was tuned for.
- **Smoothing moves its limit by the lead beyond 8 ms.** Its limit becomes Prediction plus the lead past 8 ms (the lead
  clamped to 150 ms), the same shift the SDK's window uses. Prediction keeps its meaning at the default lead, an 8 ms lead
  gives the same joints as before, and the limit still stops a pose that is too old instead of carrying it on.
- **One owner for the shift.** `displayLeadShiftMs` in the display lead module computes the shift for both the SDK's hand
  input and Smoothing.
- **One owner for the glide rule.** A leaf module holds the glide's duration, the draw check, the reach limit and the fade;
  the filter and Smoothing both call it. Smoothing loads lazily and may import leaf modules, as it does the display lead's.
- **Smoothing measures its own interval and remembers its own draw.** It keeps the time between consecutive captures, moved
  by a quarter of each new interval as the filter's is, and forgets it after a gap over 100 ms or a hand it stops correcting.
  Each sample keeps the joints it drew, their sample time, its limit and the page time of the draw (the sample time less the
  lead beyond 8 ms), which the next pose's glide starts from, so a pose arriving during a glide glides from what is left.

## Risks / Trade-offs

- A dead stop overshoots further until the stopped pose arrives, as with Smoothing off: in a replay at 1 m/s and tracking
  30 fps, up to 104 mm instead of 43 mm, and under 1 mm once the stopped pose arrived.
- At tracking 30 fps Prediction (at most 50 ms) is shorter than a pose's age when drawn, so the hand still trails before
  the next pose: on average 18 mm at 1 m/s with poses 40 ms late, against 73 mm before. The glide holds back part of each
  correction there (13 mm without it); letting the limit follow the measured delay is separate work.
