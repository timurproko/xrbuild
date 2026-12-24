## Context

`HandInput` predicts the newest tracker pose to the display time and glides each new pose's correction in from the
newest draw over one measured capture interval. That glide was made for tracking near 28 fps, where a pose arrives before
every second draw. At tracking near 60 fps a pose arrives before about every draw, so one interval ends the glide by the
next draw and every pose's correction lands in one draw, as if applied at once. A PC that tracks at about 59 fps showed it
as a hand moving in small, constant jumps. Its 69 ms display lead (it was 8 ms before the lead was measured) roughly
doubles the error each pose corrects.

## Decisions

- **Three capture intervals at 50 fps and above.** In a replay of the rig recording with that PC's camera arrivals and
  draw times at a 69 ms lead, the share of draws whose wrist step is under half or over 1.5 times the true step went from
  64% over one interval to 49% over two, 41% over three and 36% over four, while the wrist's lag behind the true hand rose
  from 8.0 mm to 9.4, 10.6 and 11.4 mm. Three intervals take most of the gain for 2.5 mm of lag.
- **One interval below 50 fps.** At 27 fps three intervals went from 57% to 48% uneven but added 6 mm of lag (18.6 to
  24.7 mm), and the glide was tuned for that range already.
- **The draw check stays one interval.** A wider check, which would let a page drawing at 30 fps beside 60 fps tracking
  glide every pose, changed nothing at a 60 fps page and is left out.
- **Each glide starts from the drawn hand.** A new pose's glide starts from where the newest draw showed the joint,
  which includes what is left of the previous glide, so the glides chain without a jump. The limit of twice the joint's
  own movement since the previous pose still lets a stopped hand end its look-ahead at once.

## Risks / Trade-offs

- A moving hand trails about 2.5 mm more at tracking 60 fps and a 69 ms lead (8.0 to 10.6 mm in the replay).
- Two other causes of the jumps stay: with the camera view on, the colour stream adds frame sets that repeat the previous
  infrared image, and a pose's capture time is the newest frame set's arrival, not its exposure. Both belong to the hand
  tracker plugin; with both gone the replay drew 33% of the steps uneven over three intervals, against 41% with them.
- The Smoothing correction layer owns its prediction, so a hand drawn through it does not glide; its prediction to the
  full display lead would need the same spreading.

## Validation

`packages/sdk/test/hand-steps.test.ts` replays the rig recording through a model of the tracker loop fed with a PC's own
camera arrivals (camera view on) and draw times, passes of 15.2 ms, at a 69 ms lead: 64% uneven and 8.85 mm step error
over one interval, 41% and 5.25 mm over three, with the wrist trailing 10.6 mm. An exact test covers the three-interval
glide at 60 fps; the 28 fps replay and the one-interval glide test still pass.
