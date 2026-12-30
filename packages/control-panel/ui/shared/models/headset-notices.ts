export const HEADSET_ANDROID_TOOLS = 'Install Android tools on this PC to use a headset.';
export const HEADSET_ANDROID_TOOLS_SETUP = `${HEADSET_ANDROID_TOOLS} On the Build tab, press Setup and install Android platform-tools (adb).`;
export const HEADSET_CABLE_FIRST = 'Plug in the Quest with a USB cable and turn on Developer Mode';
export const HEADSET_WIFI_FIRST = 'Plug in the Quest with a USB cable once to turn on ADB over Wi-Fi';
export const HEADSET_MULTIPLE = 'More than one Quest is connected; unplug the ones you do not want to run on';
export const headsetDebugging = (state: string) => `Put the headset on and allow USB debugging (it shows ${state})`;
export const HEADSET_BROWSER_UNAVAILABLE = 'Meta Browser is not available on the selected headset';
export const HEADSET_WIFI_WAITING = 'The Quest is not answering over Wi-Fi. Play waits for it; keep it on the same network as this PC';
export const HEADSET_WIFI_OTHER = 'A different Quest answered at the Wi-Fi address Play was waiting on; press Play again to run on it';
