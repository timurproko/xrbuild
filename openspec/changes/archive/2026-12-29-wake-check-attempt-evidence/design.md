## Evidence source

The check reads the panel's run log once just before its own Stop and once after it. Only the first read can qualify the attempt; a hand-back logged only after Stop is reported as caused by the check. The log resets for each run, so its lines belong to one Play.

## One attempt

The panel logs the first power reading at Play and then only changed readings. It read the headset as asleep exactly when a put-on line directly follows that first reading; the check does not judge the power words again. Every put-on must be acknowledged, because a resend after a refused put-on is not logged. An awake reading must follow, then exactly one launch, then the admitted page (the development launcher's page report, or the headset browser's page ready), then a successful hand-back. A hand-back before any page, more than one launch (a retry or fallback), or a failed hand-back leaves the attempt not qualified, with the reason.

The put-on acknowledgement is a command reply, not proof the headset woke; the awake reading is the device observation.

## Separate lines

Page admission names the lane whose page was admitted. Manual Enter is needed in the headset browser lane and not needed when the development launcher's page requested XR by itself. Draw is reported only when the panel confirmed an immersive draw and the log holds a first immersive frame after the admitted page.

## Survival

After the panel confirms a draw, the check waits a fixed time with the app open, polling the run so it knows when an end happened. It then reports the wait, the run's phase and whether the page still renewed its frame lease, and asks a wearer only while the run is still going. A run that ends after this observation adds when it ended and keeps the observation and the answer. Survival is not measured only when the run ended during the wait, or the check stopped before it.

## Code placement

The attempt and result wording live in their own module beside the check runner, with unit tests, so the check can move into a shared test registry without rewriting them.
