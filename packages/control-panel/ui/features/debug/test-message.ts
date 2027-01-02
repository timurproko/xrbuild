/** What broke in a few words, for the status line, and what to do about it, for the warning block under it. */
export interface TestProblem { what: string; fix: string }
const errorCopy: [RegExp, TestProblem][] = [
  [/workspace packages no longer match its lockfile/i, { what: 'The workspace packages are out of date', fix: 'Choose Rebuild, then start again.' }],
  [/no longer ready\. See Prerequisites|platform-tools \(adb\) are missing/i, { what: 'A prerequisite is no longer ready', fix: 'See Prerequisites, then start again.' }],
  [/same Wi-Fi/i, { what: 'The headset is not on the PC’s Wi-Fi', fix: 'Connect both to the same Wi-Fi.' }],
  [/no Quest.*over Wi-Fi|Wi-Fi.*did not reach the Quest/i, { what: 'The Quest is not answering over Wi-Fi', fix: 'Wake the Quest or connect USB to set up Wi-Fi.' }],
  [/no Quest|connect (?:one |a )?Quest|not connected over USB|USB debugging|allow debugging/i, { what: 'No headset found', fix: 'Connect the headset by USB and allow debugging.' }],
  [/browser.*(?:did not draw|view was not confirmed)|(?:did not draw|view was not confirmed).*browser/i, { what: 'The browser view was not confirmed', fix: 'Check the app in the browser window.' }],
  [/did not draw|first (?:immersive )?frame|view was not confirmed/i, { what: 'The app did not draw on the headset', fix: 'Put on the headset to wake it, then try again.' }],
  [/started after Stop/i, { what: 'The app started after Stop', fix: 'Stop should end the launch. See the log for the order of events.' }],
  [/eye identity failed \(right eye\)/i, { what: 'The clip shows the right eye', fix: 'See the log for the recorded eye check.' }],
  [/^Video\b/i, { what: 'The video check failed', fix: 'See the log for the failed check.' }],
  [/workspace app|could not find the app/i, { what: 'No app is chosen', fix: 'Choose an app.' }],
  [/hand tracking did not start|no hand|hand tracking/i, { what: 'No hand tracking yet', fix: 'Hold one hand in front of the cameras. If it stays this way, see the log.' }],
];
type Words = string | ((match: RegExpExecArray) => string);

const cueCopy: [RegExp, Words][] = [
  [/No hand seen yet/i, 'No hand seen yet'],
  [/Waiting for hand tracking/i, 'Waiting for hand tracking to start'],
  [/leave the headset off until asked/i, 'Leave the headset off until asked'],
  [/put on the headset for the package checks/i, 'Put on the headset'],
  [/checking the embedded server after (\d+) minutes/i, m => `Leave the headset off for ${m[1]} minutes`],
  [/holding (VR|MR) for (\d+) s/i, m => `Holding ${m[1].toUpperCase()} for ${m[2]} s`],
  [/moving the app to monitor (\d+) of (\d+)/i, m => `Moving the app to monitor ${m[1]} of ${m[2]}`],
  [/^Open app(?: on |$)/i, 'Opening the app'],
  [/^Display: (2D|3D)$/i, m => `Display: ${m[1].toUpperCase()}`],
  [/^Video (H264|HEVC|AV1) (2D|3D)$/i, m => `Checking ${m[1].toUpperCase()} video in ${m[2].toUpperCase()}`],
  [/^Relaunch app on /i, 'Closing and reopening the app'],
  [/^Stop while the app is launching on /i, 'Pressing Stop while the app launches'],
  [/^A second press while the app is launching on /i, 'Pressing Play twice while the app launches'],
  [/^Each connected monitor in turn on /i, 'Moving the app between monitors'],
  [/^Stopped\.?$/i, 'Stopped'],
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
  [/unplug the (?:USB )?cable/i, 'Unplug the USB cable'],
  [/plug the USB cable back|^Reconnect the USB cable/i, 'Reconnect the USB cable'],
  [/remembers no Quest over Wi-Fi/i, 'Wear the headset. Connect USB and join the PC’s Wi-Fi'],
  [/Recovery:.*keep the headset on/i, 'Keep the headset on'],
  [/Recovery: WiFi Play with the cable in/i, 'Keep the USB cable connected'],
  [/Recovery:.*Disconnected badge/i, 'Refreshing the USB connection'],
  [/found ADB over Wi-Fi already on/i, 'Restart the headset with USB connected'],
  [/put the headset on.*(?:is the app|does the app)/i, 'Can you see the app in the headset?'],
  [/newly opened app visible/i, 'Can you see the app?'],
  [/put both controllers down and raise your hands\. are your hands up/i, 'Controllers down, hands up: are your hands up?'],
  [/look at thin edges.*what changed/i, 'What changes in the edges, text or your hand?'],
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
  [/restoring the Quest.s Wi-Fi/i, 'Restoring Wi-Fi'],
  [/what you saw.*stays at Panel/i, 'Compare edges, text and your hand'],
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
  [/checking prerequisites|starting the test|preparing a fresh launch/i, 'Starting the test'],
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
  [/^results\.?$/i, 'Saving the result'],
  [/the time limit left readings incomplete/i, 'Time limit reached'],
  [/^cleanup could not be confirmed/i, 'Cleanup not confirmed'],
  [/eye identity not proven/i, 'Recorded eye not verified'],
  [/photo readback missing/i, 'Photo readback missing'],
  [/^Video\b/i, 'Some video readings are missing'],
  [/^required observations are missing/i, 'Some observations are missing'],
];

const failure = (text: string, error: boolean) => error || /\b(?:GET|POST|PUT|PATCH|DELETE)\s+\/|\b(?:Error|Exception):|\banswered \d{3}\b/i.test(text);

/** What broke and what to do about it, from the engine's own text. */
export function testProblem(text: string): TestProblem {
  return errorCopy.find(([pattern]) => pattern.test(text))?.[1] ?? { what: 'The test could not continue', fix: 'See the log for details.' };
}

/** The window's one status line: what happens now, the question, the action to take or, when `error`, what broke. */
export function testDialogMessage(text: string, error: boolean, question: boolean) {
  if (failure(text, error)) return testProblem(text).what;
  const found = cueCopy.find(([pattern]) => pattern.test(text));
  if (found) return typeof found[1] === 'string' ? found[1] : found[1](found[0].exec(text)!);
  // A question is always shown in its own words, so the person knows what each answer means. Free-form tool progress can
  // contain identifiers and local details, so it is never shown.
  const line = text.trim().replace(/\s+/g, ' ');
  if (question && line) return line[0].toUpperCase() + line.slice(1).replace(/\.$/, '');
  return 'Running';
}

/** Whether a status line asks the person to do something, and so has no "Nothing to do" under it. */
export const asksToAct = (message: string) => /^(?:put on|take off|wear|keep|hold|move|look|point|pick up|press|unplug|plug|reconnect|connect|raise|lean|stop moving|you can stop|controllers down|restart|compare|unplug)\b|\?$/i.test(message);
