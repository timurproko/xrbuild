import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

/** The parts of @bubblewrap/core 1.27.0's generated Android project that the Meta launcher patch edits, cut from its real output. */
export async function writeGeneratedProject(dir, packageId) {
  const write = async (file, text) => { await fs.mkdir(path.dirname(path.join(dir, file)), { recursive: true }); await fs.writeFile(path.join(dir, file), text); };
  await write('app/build.gradle', "dependencies {\n    implementation fileTree(include: ['*.jar'], dir: 'libs')\n    \n        implementation 'com.google.androidbrowserhelper:androidbrowserhelper:2.7.4'\n    \n}\n");
  await write('app/src/main/AndroidManifest.xml', `<manifest package="${packageId}"><application>
        <activity android:name="LauncherActivity" android:exported="true">
            <meta-data android:name="android.support.customtabs.trusted.DEFAULT_URL"
                android:value="@string/launchUrl" />
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
        <activity android:name="com.google.androidbrowserhelper.trusted.FocusActivity" />
</application></manifest>`);
  const java = path.join('app/src/main/java', ...packageId.split('.'));
  await write(path.join(java, 'LauncherActivity.java'), 'public class LauncherActivity\n        extends com.google.androidbrowserhelper.trusted.LauncherActivity {}\n');
  await write(path.join(java, 'DelegationService.java'), 'public class DelegationService extends\n        com.google.androidbrowserhelper.trusted.DelegationService {}\n');
}

/** A helper handle as metaHelper() returns it: the file and the digest it was verified to have. The build only copies the bytes. */
export async function writeHelper(root) {
  const file = path.join(root, 'meta-helper-fixture.aar'), bytes = Buffer.from('PK fixture archive bytes, copied but never compiled here');
  await fs.writeFile(file, bytes);
  return { file, sha256: createHash('sha256').update(bytes).digest('hex') };
}
