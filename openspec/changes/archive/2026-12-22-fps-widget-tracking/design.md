## Decisions

- **The library names the card.** The card library titles `core.frame` FPS and words its headline and fact labels itself, so an app built with an older runtime, which still declares Frame and Render, shows the current words without a rebuild. The runtime declaration carries the same words for newer apps.
- **Tracking comes from the session topic.** A specialised card may watch a second topic: the FPS card also subscribes to `core.session` and reads `handsHz`, the reading the header badge uses. The value shows only while hands run, green from 45 fps and amber below, never red.
- **One unit.** Tracking is a rate of frames, so it reads in fps in the widget, the Session card, the Hands tooltip and the header badges, matching the Adaptive FPS steppers.
- **Icons in the header, words in the widget.** The badges are small, so a screen icon and a hand icon replace words there; the widget has room for Render, fps and Tracking, fps.
- **Pins move with the bytes.** The Session card label and the new icon change audited setup resources and the reviewed prerequisite producer, which are re-pinned with a note naming each change.
