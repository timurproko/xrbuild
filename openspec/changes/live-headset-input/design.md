## Decisions

- A Run page carries `live` in its stamped inputs. Only then does the session ask for hand tracking whatever Input was saved, and attach controllers; Build and Publish pages carry no `live` and request what they were built with.
- Input is gated in software: with Hands off the runtime pushes a hand stream with no hands, so held hands release and Hands on starts input in the same session. Controllers are still read each frame while off, so events that arrive meanwhile cannot fire on turning it on.
- The value travels as `hands` and `controllers` in the same live headset value as Controller models, Hand ray and the pointer look; Stop discards it.
