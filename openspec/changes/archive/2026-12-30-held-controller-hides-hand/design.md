## How a held controller is recognised

Meta's browser offers hands and controllers together through the optional `tracked-sources` feature: each side has one input source, and the side's other device is in `trackedSources`. A controller in a hand is its side's input source and the hand around it stays tracked; a controller put down is only tracked and its side's hand is the input source. The runtime reads that rule directly: a side is held while a controller of that hand is in `inputSources`. It needs no device name or profile, and a browser that only switches between hands and controllers gives the same answer.

## Flicker

`HeldControllers` holds a side from the first frame its controller is an input source, so the hand stops at once and a press acts once. It releases the side only after the controller has not been an input source for 250 ms, so the headset switching back and forth at pick-up or put-down never shows the hand for a few frames.

## Where the hand leaves

`XrHands.read` and `readRays` leave out a held side's hand, so the hand input gets no new pose for it, raises no pinch or grab and has no ray. The hand input would otherwise keep a dropped hand drawn for its 400 ms dropout grace; the frame drops a held side from the sampled hands as well, so the hand stops drawing, touching and pointing on the first frame. The controller model already hides only where a hand of its side is drawn, so a held controller's model shows without a change there.

## Inputs

The rule applies only while both Hands and Controllers are on. With Hands only the controller is not read and the hand around it stays drawn; with Controllers only no hand is read.

## On a Quest

The Both step of Debug Tests > Headset > Headset Hands and Controllers already shows it: after picking up one controller and raising the other hand, its reading reports one hand drawn, one active controller and one tracked controller, and its diagnostic shows the Quest still tracking the holding hand.
