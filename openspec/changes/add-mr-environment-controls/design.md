## Look

Dimming the room to Brightness b and then fading it to Tint T by Strength s gives coverage `alpha = 1 − b(1 − s)` and a
premultiplied colour `s·T`. The straight clear colour is `s·T / alpha`. At alpha 0 (Brightness 100, Strength 0) there is
no clear and the room is seen as it is.

## Clear

three.js forces a transparent clear in an `alpha-blend` session whatever the clear colour is, so the runtime sets the clear
on the colour buffer state and clears before the app pass, then turns `autoClear` off for that frame. It does nothing for an
opaque run.

## Live channel

One runtime-settings slot, `headset.environment`, carries a request with `color` and/or `mr`. A VR frame confirms only a
request with `color`, an MR frame only one with `mr`. The host keeps the earlier confirmed parts so one confirmation does
not erase the other. The service refuses Color while Output is MR and the MR look while it is not.

## Saved values

`headset.environment` holds `color`, `brightness`, `tint` and `tintStrength`, each left out at its default. The stamped page
value is `environment: { color?, mr? }`, with `color` only for VR or a live run and `mr` only for MR or a live run.
