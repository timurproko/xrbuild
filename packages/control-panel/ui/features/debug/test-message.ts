const errorCopy: [RegExp, string][] = [
  [/workspace packages no longer match its lockfile/i, 'Choose Rebuild to update the packages this test needs.'],
  [/Headset Setup/i, 'Finish Headset Setup before trying again.'],
  [/no Quest|connect (?:one |a )?Quest|not connected over USB|USB debugging|allow debugging/i, 'Connect the headset by USB and allow debugging.'],
  [/same Wi-Fi|no .*Wi-Fi/i, 'Connect the headset and PC to the same Wi-Fi network.'],
  [/did not draw|first (?:immersive )?frame|view was not confirmed/i, 'Put on the headset and check that the app is visible.'],
  [/workspace app|could not find the app/i, 'Choose an app to run this test.'],
  [/no hand|hand tracking/i, 'Check that hand tracking is on and hold a hand in view.'],
];

const cueCopy: [RegExp, string][] = [
  [/Press Enter in Meta Browser/i, 'Press Enter in Meta Browser on the headset.'],
  [/not drawn an immersive frame|immersive session started/i, 'Put on the headset and wait for the app to appear.'],
  [/The panel queued this launch/i, 'The app will open after the current job finishes.'],
  [/Take the headset off and let it fall asleep/i, 'Take off the headset and leave it alone until its screen goes dark.'],
  [/take the headset off again/i, 'Take off the headset and leave the app open until the test asks you to put it on.'],
  [/keep both controllers near you/i, 'Put on the headset and keep both controllers within reach.'],
  [/look at edges, then at the whole view/i, 'Put on the headset and examine the edges before looking at the whole view.'],
  [/variant.*headset|Waking the headset|starting .* on the Quest/i, 'Put on the headset while the app opens.'],
  [/starting the Dev server|Dev dependencies|disposable Dev server app/i, 'Preparing the app for this test.'],
  [/Plug the Quest into this PC by USB, put it on/i, 'Connect the headset by USB and put it on at the home view.'],
  [/leave the cable in.*take the headset off/i, 'Keep the cable in and take off the headset until its screen goes dark.'],
  [/leave the cable in for this whole step/i, 'Connect the headset by USB and leave the cable in for this step.'],
  [/put the headset back on.*home view/i, 'Put on the headset and wait for its home view.'],
  [/unplug the USB cable.*take the headset off/i, 'Unplug the headset and leave it off until asked to put it on.'],
  [/cable is still disconnected/i, 'Unplug the headset cable and plug it back in.'],
  [/unplug the (?:USB )?cable/i, 'Unplug the headset’s USB cable.'],
  [/plug the USB cable back/i, 'Plug the headset’s USB cable back in.'],
  [/remembers no Quest over Wi-Fi/i, 'Connect the headset by USB and keep it on the same Wi-Fi as this PC.'],
  [/found ADB over Wi-Fi already on/i, 'Restart the headset with the USB cable plugged in to repeat the check.'],
  [/put the headset on.*(?:is the app|does the app)/i, 'Can you see the app after putting on the headset?'],
  [/Look at thin edges.*what changed/i, 'What changes in the thin edges, small text or your hand as the width switches?'],
  [/point at a button.*where is the dot/i, 'Where is the dot when you point at a button?'],
  [/raise your hands.*what worked/i, 'What works when you raise your hands and press a controller trigger?'],
  [/look at your hands in the headset system menu/i, 'Open the headset menu and look at your fingers and the edge of your wrists.'],
  [/bend your fingers.*how do they look/i, 'How do your fingers look next to the headset’s own hands when you bend them?'],
  [/look at the wrist edge.*how does it look/i, 'How does the edge of your wrist look next to the headset’s own hands?'],
  [/touch a button with your left hand.*did it respond/i, 'Does a button respond to your left hand?'],
  [/touch a button with your right hand.*did it respond/i, 'Does a button respond to your right hand?'],
  [/room visible in MR/i, 'Did you see the room in mixed reality and the app’s background in virtual reality?'],
  [/is the app immersive with hands/i, 'Did the app open in the headset with your hands visible?'],
  [/raise your hands.*ray from each hand/i, 'With the controllers down, does each raised hand show a ray?'],
  [/pinch.*did the button press/i, 'Does pinching press the button when you point at it?'],
  [/is there a ray with no dot at its end/i, 'Do the controllers show a ray without a dot when you point at a button?'],
  [/hands are now on.*did it respond/i, 'Does a panel button respond when you touch it with your finger?'],
  [/pick up the controllers.*back in each hand/i, 'Do you see the ray and model in each hand after picking up the controllers?'],
  [/controllers are now off.*did the rays and models go/i, 'Did the rays and controller models disappear?'],
  [/controllers are on again.*are the rays and models back/i, 'Did the rays and controller models come back?'],
  [/building the embedded test package/i, 'Wait for the test to finish building the app.'],
  [/restoring the Quest.s Wi-Fi/i, 'Wait while the test restores Wi-Fi and removes its app.'],
  [/reading its page through adb/i, 'Leave the app open for ten minutes.'],
  [/checking immersive entry|starting Dev server on the Wi-Fi link/i, 'Leave the headset plugged in while the app starts.'],
  [/hold one hand|keep one hand|move (?:one|a|the|your) hand|keep moving the hand/i, 'Keep one hand moving in front of the cameras.'],
  [/recording the cameras/i, 'Hold one hand in front of the cameras while the test records.'],
  [/you can stop moving|replaying the recording/i, 'You can stop moving while the test reads the results.'],
  [/switching|changing .* while the app runs/i, 'Watch for the change while the app stays open.'],
  [/first start after an update|^starting /i, 'Wait for the app to open.'],
  [/checking .*reload/i, 'Wait for the app to reload on the headset.'],
  [/checking that .* builds are current/i, 'Checking that the app and hand tracker are up to date.'],
  [/Answer saved/i, 'Getting the next step ready.'],
];

export function testDialogMessage(text: string, error: boolean, question: boolean) {
  const failed = error || /\b(?:GET|POST|PUT|PATCH|DELETE)\s+\/|\b(?:Error|Exception):|\banswered \d{3}\b/i.test(text);
  const copy = (failed ? errorCopy : cueCopy).find(([pattern]) => pattern.test(text))?.[1];
  if (copy) return copy;
  if (failed) return 'The test could not continue; see the log for details.';
  // Free-form progress from tools is not a user instruction. Keep only the authored, short cues in the dialog.
  const line = text.trim().replace(/\s+/g, ' ');
  if (line && line.length <= 110 && !/[.!?]\s|[a-z]:[\\/]|https?:\/\/|\/api\/|\b[\da-f]{12,}\b|\b(?:ADB|stderr|lockfile|TensorRT|CUDA|lease|framebuffer)\b/i.test(line)) {
    const sentence = line[0].toUpperCase() + line.slice(1);
    return /[.?!]$/.test(sentence) ? sentence : `${sentence}.`;
  }
  return question ? 'Choose the answer that matches what you see.' : 'The test is running; see the log for details.';
}
