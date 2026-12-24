## Context

The hand filter glides each new pose's correction in from the newest draw: over one capture interval, or three at tracking
50 fps and above, where a 60 fps page draws about once per pose. A layer that owns smoothing, such as Smoothing, predicts in
place of the filter, so the filter skips its glide there. Smoothing showed each new pose's prediction at once.

## Goals / Non-Goals

**Goals:** with Smoothing on, a moving hand advances as evenly as with Smoothing off, by the same rule.

**Non-goals:** making Smoothing's limit follow the measured tracker delay; changing the filter's glide; a glide for other
correction modules.

## Decisions

- **One owner for the glide rule.** A leaf module holds the glide's duration, the draw check, the reach limit and the fade.
  The filter and Smoothing both call it, so a later change to the rule changes both. Smoothing loads lazily and may import
  leaf modules, as it already does the display lead's.
- **Smoothing measures its own interval and remembers its own draw.** It keeps the time between consecutive captures, moved
  by a quarter of each new interval as the filter's is, and forgets it after a gap over 100 ms or a hand it stops correcting.
  Each sample keeps the joints it drew, their sample time, its limit and the page time of the draw (the sample time less the
  lead beyond 8 ms), which the next pose's glide starts from.
- **The glide starts from the drawn joints, not the predicted ones.** A pose that arrives during a glide glides from what is
  left of it, as the filter's does.

## Risks / Trade-offs

- At tracking 30 fps with poses 40 ms late, a pose is older than Smoothing's limit when drawn, and the glide holds back part
  of each correction: in a replay at 1 m/s and a 69 ms lead the hand trails 18 mm on average instead of 13 mm. Letting the
  limit follow the measured delay would remove most of that; it is separate work.
- After a dead stop, the drawn hand stays up to 0.7 mm past where it stopped for one glide after the stopped pose arrives.
