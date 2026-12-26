import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { download } from './install.mjs';
import { contextPaths, plain } from './ownership.mjs';

const release = Object.freeze({
  version: '1.11.1',
  url: 'https://github.com/Igalia/wolvic/releases/download/v1.11.1/Wolvic-oculusvr-arm64-gecko-generic-release.apk',
  sha256: '669d50cb396fde2994b0dfa0ceb3f93506925fac4e3d23dc292354fbf3d86cb2',
  size: 142109399,
  packageId: 'com.igalia.wolvic',
  activity: 'com.igalia.wolvic.VRBrowserActivity',
});

export function headsetDevRuntime(context, fetchImpl = globalThis.fetch) {
  return Object.freeze({
    label: 'Immersive headset runtime',
    detail: `Downloads about ${Math.round(release.size / 1048576)} MB and installs it on the connected headset. Finish its one-time terms and privacy setup there`,
    version: release.version,
    packageId: release.packageId,
    activity: release.activity,
    launchOptions: Object.freeze({ launch_immersive: true, hide_webxr_interstitial: true, hide_whats_new: true, launch_immersive_element_xpath: '//*[@data-app-immersive-entry]' }),
    async withInstaller({ log, signal, install }) {
      const { config } = await contextPaths(context);
      await plain(config, true);
      await fs.mkdir(config, { recursive: true });
      const scratch = path.join(config, `.run-runtime-${randomUUID()}`);
      await fs.mkdir(scratch);
      try {
        const apk = path.join(scratch, 'runtime.apk');
        await download(release.url, apk, { expected: release.sha256, size: release.size, exactSize: true, log, fetchImpl, signal });
        signal?.throwIfAborted();
        log('Release checksum verified. Installing on the selected headset.');
        await install(apk);
      } finally {
        await fs.rm(scratch, { recursive: true, force: true });
      }
    },
  });
}
