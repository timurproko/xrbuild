const errorCopy: [RegExp, string][] = [
  [/workspace packages no longer match its lockfile/i, 'Choose Rebuild'],
  [/no longer ready\. See Prerequisites|platform-tools \(adb\) are missing/i, 'A prerequisite is no longer ready'],
  [/no Quest|connect (?:one |a )?Quest|not connected over USB|USB debugging|allow debugging/i, 'Connect the headset by USB and allow debugging'],
  [/same Wi-Fi|no .*Wi-Fi/i, 'Connect the headset and PC to the same Wi-Fi'],
  [/did not draw|first (?:immersive )?frame|view was not confirmed/i, 'Put on the headset and check the app'],
  [/workspace app|could not find the app/i, 'Choose an app'],
  [/no hand|hand tracking/i, 'Turn on hand tracking and hold up a hand'],
];

const cueCopy: [RegExp, string][] = [
  [/^App open$/i, 'App open'],
  [/take the headset off again/i, 'Take off the headset and leave the app open'],
  [/take the headset off and let it fall asleep/i, 'Take off the headset and wait for a dark screen'],
  [/headset off your head with its screen dark/i, 'Is the headset off and its screen dark?'],
  [/keep both controllers near you/i, 'Wear the headset and keep both controllers nearby'],
  [/look at edges, then at the whole view/i, 'Look at the edges, then the whole view'],
  [/variant.*headset|starting .* on the Quest/i, 'Put on the headset'],
  [/disposable Dev server app/i, 'Preparing the app'],
  [/Plug the Quest into this PC by USB, put it on/i, 'Connect USB and open the headset home view'],
  [/keep the cable in.*headset off for 10 seconds/i, 'Keep USB in, take off the headset for 10s, put it back on'],
  [/leave the cable in.*take the headset off/i, 'Leave USB in and take off the headset until its screen is dark'],
  [/leave the cable in for this whole step/i, 'Put on the headset and leave USB connected'],
  [/put the headset back on.*home view/i, 'Put on the headset and wait for Home'],
  [/unplug the USB cable.*take the headset off/i, 'Unplug USB and take off the headset until the screen goes dark'],
  [/cable is still disconnected/i, 'Unplug and reconnect USB'],
  [/unplug the (?:USB )?cable/i, 'Unplug the headset cable'],
  [/plug the USB cable back/i, 'Reconnect the headset cable'],
  [/remembers no Quest over Wi-Fi/i, 'Wear the headset. Connect USB and join the PC’s Wi-Fi'],
  [/Recovery:.*keep the headset on/i, 'Keep the headset on'],
  [/Recovery:.*Disconnected badge/i, 'Refreshing the USB connection'],
  [/found ADB over Wi-Fi already on/i, 'Restart the headset with USB connected'],
  [/put the headset on.*(?:is the app|does the app)/i, 'Can you see the app in the headset?'],
  [/newly opened app visible/i, 'Can you see the app?'],
  [/put both controllers down and raise your hands\. are your hands up/i, 'Controllers down, hands up: are your hands up?'],
  [/is the app drawing, with no browser asking for Enter/i, 'Is the app drawing, with no Enter asked?'],
  [/look at thin edges.*what changed/i, 'What changes in the edges, text or your hand?'],
  [/thin edges, small text and your hand look the same/i, 'Do edges, text and your hand look the same at both widths?'],
  [/point at a button.*where is the dot/i, 'Point at a button: where is the dot?'],
  [/point at a button.*is the dot on the button/i, 'Point at a button: is the dot on it?'],
  [/pick up one controller and touch a button/i, 'Pick up one controller and touch a button with your free hand'],
  [/controllers only, controller on/i, 'Do you see both controller rays and models?'],
  [/raise your hands.*what worked/i, 'Raise your hands and press a trigger: what works?'],
  [/raise your hands.*did only the hands work/i, 'Raise your hands and press a trigger: do only the hands work?'],
  [/room visible in MR/i, 'Did the room and app backgrounds switch?'],
  [/is the app immersive with hands/i, 'Can you see the app and your hands?'],
  [/raise your hands.*ray from each hand/i, 'Put controllers down: does each hand show a ray?'],
  [/pinch.*did the button press/i, 'Point and pinch: does the button respond?'],
  [/is there a ray with no dot at its end/i, 'Point with the controllers: rays without dots?'],
  [/hands are now on.*did it respond/i, 'Put controllers down: does a button respond to touch?'],
  [/pick up the controllers.*back in each hand/i, 'Pick up the controllers: are rays and models back?'],
  [/controllers are now off.*did the rays and models go/i, 'Did the rays and controllers disappear?'],
  [/controllers are on again.*are the rays and models back/i, 'Are the rays and controllers back?'],
  [/controller on: hold both controllers/i, 'Hold both controllers: are both models visible?'],
  [/press the trigger, the grip and each button/i, 'Press each control: does it move on the model?'],
  [/controller at (waist|chest|eye) height/i, 'Point at the panel: is the dot round and on top?'],
  [/hold both controllers.*models and their rays/i, 'Point both controllers: do you see models and rays?'],
  [/dot on the tip of the ray/i, 'Lean back: does the dot stay on the ray tip?'],
  [/when did it change/i, 'When did it change?'],
  [/did it change within a second/i, 'Did it change within a second?'],
  [/preparing an embedded UI Kit copy/i, 'Preparing the test app'],
  [/building the embedded test package/i, 'Building the test app'],
  [/transferring and installing/i, 'Installing the test app'],
  [/verifying the installed package/i, 'Checking the installed app'],
  [/restoring the Quest.s Wi-Fi/i, 'Restoring Wi-Fi and removing the test app'],
  [/reading its page through adb/i, 'Leave the app open for ten minutes'],
  [/what you saw.*stays at Panel/i, 'Compare edges, text and your hand'],
  [/verifying the installed Windows package/i, 'Checking the installed app'],
  [/finding the XR Build control panel/i, 'Connecting to the control panel'],
  [/checking immersive entry|starting Dev server on the Wi-Fi link/i, 'Keep the headset plugged in'],
  [/hold your hand still/i, 'Hold one hand still in view'],
  [/move your hand slowly/i, 'Move your hand slowly'],
  [/move your hand fast/i, 'Move your hand fast'],
  [/hold one hand|keep one hand|move (?:one|a|the|your) hand|keep moving the hand/i, 'Keep one hand moving in view'],
  [/recording the cameras/i, 'Hold one hand in view'],
  [/replaying the recording/i, 'Stop moving and leave the window open'],
  [/you can stop moving/i, 'You can stop moving'],
  [/switching.*Wear the headset/i, 'Wear the headset'],
  [/checking .*reload/i, 'Waiting for the app to reload'],
  [/checking that .* builds are current|checking that this PC has/i, 'Checking what the test needs'],
  [/first start after an update|^starting |opening the app in the Browser/i, 'Opening the app'],
  [/Answer saved/i, 'Getting the next step ready'],
  [/reading (?:its logs|the logs|the Hands recording)/i, 'Reading the results'],
  [/taking a photo/i, 'Taking a photo'],
  [/looking for a Hands recording target/i, 'Preparing to record hands'],
  [/recording Hands/i, 'Keep one hand in view'],
  [/ending the run in the middle/i, 'Stopping during recording'],
  [/stopping the app|closing any app/i, 'Closing the app'],
  [/copying UI Kit|copying the selected app|preparing an owned launch/i, 'Preparing the app'],
  [/reopening the embedded app/i, 'Reopening without Wi-Fi'],
  [/checking prerequisites|preparing the selected check|preparing a fresh launch/i, 'Preparing the test'],
  [/^measurements recorded|^results$/i, 'Measurements recorded'],
  [/^required observations are missing/i, 'Some observations are missing'],
];

const headsetPreparationCopy: [RegExp, string][] = [
  [/Android Browser Helper.*(?:missing|pin)/i, 'The Android Browser Helper is missing or changed'],
  [/toolchain is not configured|Headset builds need a reviewed Android toolchain/i, 'The Headset toolchain is unavailable'],
  [/signing (?:is not set up|operation is active|identity (?:changed|is invalid))/i, 'The app signing identity is not ready'],
  [/Android tools record/i, 'Could not open Android platform-tools'],
  [/test package is already installed/i, 'The test app is already installed'],
  [/package result is outside/i, 'The package was written to an unexpected folder'],
  [/could not identify the installed test package/i, 'Could not verify the installed test app'],
];
const headsetPreparationFailure = ['Could not prepare the test app', 'Could not build the headset package', 'Could not install the test app', 'Could not verify the installed test app'];

export function testDialogMessage(text: string, error: boolean, question: boolean, headsetPreparation?: number) {
  const failed = error || /\b(?:GET|POST|PUT|PATCH|DELETE)\s+\/|\b(?:Error|Exception):|\banswered \d{3}\b/i.test(text);
  if (failed && headsetPreparation !== undefined) {
    const reason = headsetPreparationCopy.find(([pattern]) => pattern.test(text))?.[1];
    if (reason) return reason;
  }
  const copy = (failed ? errorCopy : cueCopy).find(([pattern]) => pattern.test(text))?.[1];
  if (copy) return copy;
  if (failed && headsetPreparation !== undefined) {
    const label = ['Test app preparation failed', 'Package build failed', 'Test app install failed', 'Package verification failed'][headsetPreparation];
    const reason = text.trim().replace(/^(?:Headset package did not finish:|(?:GET|POST|PUT|PATCH|DELETE)\s+\S+\s+answered\s+\d+:)\s*/i, '')
      .replace(/(?:[a-z]:[\\/]|\\\\|\/(?!api\/))[\w.\\/ -]+/gi, '[path]')
      .split(/(?<=[.!?])\s|[\r\n]/, 1)[0].replace(/[.!?]+$/, '').trim();
    if (label && reason) return `${label}: ${reason.slice(0, Math.max(0, 80 - label.length))}. See log`;
    return headsetPreparationFailure[headsetPreparation] ?? 'See the log for details';
  }
  if (failed) return 'See the log for details';
  // A question is always shown in its own words, so the person knows what each answer means. Free-form tool progress can
  // contain identifiers and local details, so it is never shown.
  const line = text.trim().replace(/\s+/g, ' ');
  if (question && line) return line[0].toUpperCase() + line.slice(1).replace(/\.$/, '');
  return 'Running';
}
