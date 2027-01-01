export const HEADSET_ANDROID_TOOLS = 'Install Android tools on this PC to use a headset.';
export const HEADSET_ANDROID_TOOLS_SETUP = `${HEADSET_ANDROID_TOOLS} On the Build tab, press Setup and install Android platform-tools (adb).`;
export const HEADSET_CABLE_FIRST = 'Plug in the Quest with a USB cable and turn on Developer Mode';
export const HEADSET_WIFI_FIRST = 'Plug in the Quest with a USB cable once to turn on ADB over Wi-Fi';
export const HEADSET_MULTIPLE = 'More than one Quest is connected; unplug the ones you do not want to run on';
export const headsetDebugging = (state: string) => `Put the headset on and allow USB debugging (it shows ${state})`;
export const HEADSET_BROWSER_UNAVAILABLE = 'Meta Browser is not available on the selected headset';
export const HEADSET_WIFI_WAITING = 'The Quest is not answering over Wi-Fi. Play waits for it; keep it on the same network as this PC';
export const HEADSET_WIFI_OTHER = 'A different Quest answered at the Wi-Fi address Play was waiting on; press Play again to run on it';
// What the Cable Disconnected press found when adb listed no USB Quest, one line each (src/headset-usb.ts).
export const HEADSET_USB_UNREAD = 'Quest still not detected over USB. Check the cable and try again.';
export const HEADSET_USB_BUSY = 'Windows sees the Quest but adb does not. Press again when nothing is running.';
export const HEADSET_USB_ADB_LOST = 'Windows sees the Quest but adb does not, even after a restart. Replug the Quest.';
export const HEADSET_USB_DEBUGGING_OFF = 'The Quest is plugged in but USB debugging is off. Turn on Developer Mode.';
export const HEADSET_USB_FAILED = 'Windows lists the Quest with a USB error. Replug it or try another USB port.';
export const HEADSET_USB_ABSENT = 'Windows does not see the Quest on USB. Replug it or try another USB port.';
export const HEADSET_USB_NOT_BACK = 'The Quest did not come back on USB. Replug it or try another USB port.';
