## Order

Each Hand appearance part launches the disposable copy and waits for its first drawn frame before the first question. The reference is the Quest's own hands, seen by opening the Quest menu while the app runs; the Quest draws that menu over the running app, so no second launch is needed.

## Quest menu

The check reads nothing from the run between the first drawn frame and the last answer. A frame lease that lapses while the menu is open therefore neither ends the step nor counts as a failure. The run's final read comes after the touch questions, which the wearer answers in the app.

## Answers

The answer choices are unchanged, so the report's incomplete rule (Reference unavailable, Could not compare) and each part's answers stay as they were.

## Text at the first frame

Two waits decide when a headset app has drawn: the shared one that most headset tests launch through, and the one inside the Headset, Wake and Quest connection launches. Each now requires the launching test's own text and shows it the moment the frame is confirmed, before it returns, so no caller can leave a waiting text up by forgetting to replace it. A launch without that text fails at once instead of running with a stale dialog.

The second wait shows its waiting text only at the first launch or when Enter is needed in Meta Browser, so it replaces the text only when it showed one.

## Reading of the first frame

The panel counts the first drawn frame only once the page reports a frame with a tracked viewer pose, after the session started, and only while the page renews its frame lease. A page can therefore draw before the headset tracks the wearer, or keep drawing after its lease lapsed until it ends its own session, while the panel still reads no frame. In both cases the waiting text stays until the panel counts a frame; a lapse after the first frame is past the wait and does not bring a waiting text back.
