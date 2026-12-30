## Why

With Hands and Controllers both on, a person holding a controller on a Meta Quest saw their hand skeleton drawn over it, two rays leaving that hand and no controller model. The headset keeps tracking the hand around a held controller, the page drew and pointed with that hand as well, and the controller model hid because a hand of its side was tracked. One press could also act twice, once by the trigger and once by the hand's pinch.

## What changes

- A side whose controller is the session's input source is held: its hand is not read, so it is not drawn, has no ray and touches or pinches nothing.
- The held side is decided per side, from the first frame the controller is an input source, and stays held until the controller has not been one for 250 ms, so the hand does not flicker while the headset settles.
- A controller lying down (only tracked) holds nothing: its side's hand stays drawn and working, and the model still hides under that hand.
- With Input set to Hands only or Controllers only nothing changes.

## Impact

The headset runtime's WebXR reading (`webxr.ts`) and frame (`index.ts`), its tests, the runtime README, the controller models page and the controller-input and controller-models specifications. No panel setting, published value or Debug Tests step changes.
