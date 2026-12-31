const errorCopy: [RegExp, string][] = [
  [/workspace packages no longer match its lockfile/i, 'Choose Rebuild'],
  [/Headset Setup/i, 'Finish Headset Setup'],
  [/no Quest|connect (?:one |a )?Quest|not connected over USB|USB debugging|allow debugging/i, 'Connect the headset by USB and allow debugging'],
  [/same Wi-Fi|no .*Wi-Fi/i, 'Connect the headset and PC to the same Wi-Fi'],
  [/did not draw|first (?:immersive )?frame|view was not confirmed/i, 'Put on the headset and check the app'],
  [/workspace app|could not find the app/i, 'Choose an app'],
  [/no hand|hand tracking/i, 'Turn on hand tracking and hold up a hand'],
];

const cueCopy: [RegExp, string][] = [
  [/Press Enter in Meta Browser/i, 'Press Enter in Meta Browser'],
  [/not drawn an immersive frame|immersive session started/i, 'Put on the headset'],
  [/The panel queued this launch/i, 'Waiting for the current job'],
  [/take the headset off again|take the headset off and let it fall asleep/i, 'Take off the headset until the screen goes dark'],
  [/keep both controllers near you/i, 'Wear the headset and keep both controllers nearby'],
  [/look at edges, then at the whole view/i, 'Look at the edges, then the whole view'],
  [/variant.*headset|Waking the headset|starting .* on the Quest/i, 'Put on the headset'],
  [/starting the Dev server|Dev dependencies|disposable Dev server app/i, 'Preparing the app'],
  [/Plug the Quest into this PC by USB, put it on/i, 'Connect USB and open the headset home view'],
  [/leave the cable in.*take the headset off/i, 'Keep USB connected and take off the headset'],
  [/leave the cable in for this whole step/i, 'Keep the headset connected by USB'],
  [/put the headset back on.*home view/i, 'Put on the headset at its home view'],
  [/unplug the USB cable.*take the headset off/i, 'Unplug and take off the headset'],
  [/cable is still disconnected/i, 'Reconnect the headset cable'],
  [/unplug the (?:USB )?cable/i, 'Unplug the headset cable'],
  [/plug the USB cable back/i, 'Reconnect the headset cable'],
  [/remembers no Quest over Wi-Fi/i, 'Connect USB and join the same Wi-Fi'],
  [/found ADB over Wi-Fi already on/i, 'Restart the headset with USB connected'],
  [/put the headset on.*(?:is the app|does the app)|newly opened app visible/i, 'Can you see the app?'],
  [/look at thin edges.*what changed/i, 'What changes in the edges, text or your hand?'],
  [/point at a button.*where is the dot/i, 'Point at a button: where is the dot?'],
  [/raise your hands.*what worked/i, 'Raise your hands and press a trigger: what works?'],
  [/look at your hands in the headset system menu/i, 'Check fingers and wrists in the headset menu'],
  [/bend your fingers.*how do they look/i, 'Bend your fingers: how do they compare?'],
  [/look at the wrist edge.*how does it look/i, 'How does the wrist edge compare?'],
  [/touch a button with your left hand.*did it respond/i, 'Does a button respond to your left hand?'],
  [/touch a button with your right hand.*did it respond/i, 'Does a button respond to your right hand?'],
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
  [/press the trigger, the grip and each button/i, 'Do the trigger, grip and buttons move?'],
  [/controller at (waist|chest|eye) height/i, 'Point at the panel: is the dot round and on top?'],
  [/hold both controllers.*models and their rays/i, 'Point both controllers: do you see models and rays?'],
  [/dot on the tip of the ray/i, 'Lean back: does the dot stay on the ray tip?'],
  [/when did it change/i, 'When did it change?'],
  [/building the embedded test package/i, 'Building the test app'],
  [/transferring and installing/i, 'Installing the test app'],
  [/verifying the installed package/i, 'Checking the installed app'],
  [/restoring the Quest.s Wi-Fi/i, 'Restoring Wi-Fi and removing the test app'],
  [/reading its page through adb/i, 'Leave the app open for ten minutes'],
  [/checking immersive entry|starting Dev server on the Wi-Fi link/i, 'Keep the headset plugged in'],
  [/hold one hand|keep one hand|move (?:one|a|the|your) hand|keep moving the hand/i, 'Keep one hand moving in view'],
  [/recording the cameras/i, 'Hold one hand in view'],
  [/you can stop moving|replaying the recording/i, 'You can stop moving'],
  [/keep your hands and controllers as you answered/i, 'Keep your hands and controllers still'],
  [/switching.*Wear the headset/i, 'Wear the headset'],
  [/checking .*reload/i, 'Waiting for the app to reload'],
  [/checking that .* builds are current|checking that this PC has/i, 'Checking what the test needs'],
  [/first start after an update|^starting |opening the app in the Browser/i, 'Opening the app'],
  [/Answer saved/i, 'Getting the next step ready'],
  [/reading (?:its logs|the logs|the Hands recording)/i, 'Reading the results'],
  [/taking a photo/i, 'Taking a photo'],
  [/looking for a Hands recording target/i, 'Preparing to record hands'],
  [/ending the run in the middle/i, 'Stopping during recording'],
  [/stopping the app|closing any app/i, 'Closing the app'],
  [/reopening the embedded app/i, 'Reopening without Wi-Fi'],
  [/checking prerequisites|preparing the selected check|preparing a fresh launch/i, 'Preparing the test'],
  [/^measurements recorded|^results$/i, 'Measurements recorded'],
  [/^required observations are missing/i, 'Some observations are missing'],
];

export function testDialogMessage(text: string, error: boolean, question: boolean) {
  const failed = error || /\b(?:GET|POST|PUT|PATCH|DELETE)\s+\/|\b(?:Error|Exception):|\banswered \d{3}\b/i.test(text);
  const copy = (failed ? errorCopy : cueCopy).find(([pattern]) => pattern.test(text))?.[1];
  if (copy) return copy;
  if (failed) return 'See the log for details';
  // Free-form tool progress can contain identifiers and local details. Only retain short, plain wearer prompts.
  const line = text.trim().replace(/\s+/g, ' ');
  if (question && line && line.length <= 64 && !/[.!?]\s|[a-z]:[\\/]|https?:\/\/|\/api\/|\b[\da-f]{12,}\b|\b(?:ADB|stderr|lockfile|TensorRT|CUDA|lease|framebuffer)\b/i.test(line)) {
    return line[0].toUpperCase() + line.slice(1).replace(/\.$/, '');
  }
  return question ? 'Choose what you see' : 'Test in progress';
}
