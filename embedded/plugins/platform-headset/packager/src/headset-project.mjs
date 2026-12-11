import fs from 'node:fs/promises';
import path from 'node:path';
import {contentSource,startMode,launchQuery} from './content-source.mjs';
const java=Object.fromEntries(await Promise.all(['LocalContent','LocalService'].map(async name=>[name,await fs.readFile(new URL('../templates/'+name+'.java',import.meta.url),'utf8')])));
const xml=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const string=v=>xml('"'+String(v).replaceAll('\\','\\\\').replaceAll('"','\\"').replaceAll('\n','\\n').replaceAll('\r','\\r')+'"');
/** One browser shell, independently parameterized by immutable content source and initial presentation. */
export async function createHeadsetProject(dir,o,helperBytes) {
 if(!/^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/.test(o.packageId)||!/^\d+\.\d+\.\d+$/.test(o.version)||!Number.isSafeInteger(o.versionCode))throw Error('Invalid headset Android identity');
 if(!helperBytes?.length)throw Error('Install the licensed Launcher helper through Headset setup');
 const content=o.content??contentSource(o.embed,o.launchUrl??('https://'+o.host+o.scopePath));
 const mode=startMode(o.startMode),local=content.kind==='bundled',appMode=mode==='immersive'?'immersive':'2D';
 const query=launchQuery(mode,local),remote=local?'':content.url+query,pkg=o.packageId,base='app/src/main/',javaBase=base+'java/'+pkg.replaceAll('.','/')+'/';
 const applicationMode='<meta-data android:name="horizonos.pwa.APP_MODE" android:value="@string/start_mode"/>';
 const files={
  'settings.gradle':`pluginManagement { repositories { google(); mavenCentral(); gradlePluginPortal() } }\ndependencyResolutionManagement { repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS); repositories { google(); mavenCentral() } }\nrootProject.name='HeadsetApp'\ninclude ':app'\n`,
  'build.gradle':`plugins { id 'com.android.application' version '8.13.2' apply false }\n`,
  'gradle.properties':'android.useAndroidX=true\norg.gradle.jvmargs=-Xmx2048m\n',
  'app/build.gradle':`plugins { id 'com.android.application' }\nandroid { namespace '${pkg}'; compileSdk 36; buildToolsVersion '36.1.0'\n defaultConfig { applicationId '${pkg}'; minSdk 24; targetSdk 34; versionCode ${o.versionCode}; versionName '${o.version}' }\n compileOptions { sourceCompatibility JavaVersion.VERSION_17; targetCompatibility JavaVersion.VERSION_17 }\n}\ndependencies { implementation files('libs/browser-helper.aar'); implementation 'androidx.browser:browser:1.4.0'; implementation 'androidx.core:core:1.9.0'; implementation 'androidx.annotation:annotation:1.1.0' }\n`,
  'app/libs/browser-helper.aar':helperBytes,
  [base+'res/values/strings.xml']:`<resources><string name="app_name" formatted="false">${string(o.title)}</string><string name="start_mode">${appMode}</string><string name="content_source">${content.kind}</string><string name="launch_url" formatted="false">${string(local?'http://localhost/':remote)}</string></resources>\n`,
  [base+'res/xml/network_security_config.xml']:'<network-security-config><base-config cleartextTrafficPermitted="false"/><domain-config cleartextTrafficPermitted="true"><domain includeSubdomains="true">localhost</domain></domain-config></network-security-config>\n',
  [base+'AndroidManifest.xml']:`<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="${pkg}">
 <uses-permission android:name="android.permission.INTERNET"/>
 ${local?'<uses-permission android:name="android.permission.FOREGROUND_SERVICE"/><uses-permission android:name="android.permission.FOREGROUND_SERVICE_SPECIAL_USE"/>':''}
 <uses-permission android:name="com.oculus.permission.HAND_TRACKING"/>
 <uses-feature android:name="android.hardware.vr.headtracking" android:version="1" android:required="false"/>
 <uses-feature android:name="oculus.software.handtracking" android:required="false"/>
 <queries><package android:name="com.oculus.browser"/></queries>
 <application android:allowBackup="false" android:label="@string/app_name" android:theme="@android:style/Theme.Translucent.NoTitleBar" android:networkSecurityConfig="@xml/network_security_config"${o.iconBytes?' android:icon="@drawable/app_icon"':''}>
  <meta-data android:name="app.content.SOURCE" android:value="@string/content_source"/>
  ${mode==='immersive'?'<meta-data android:name="com.oculus.ossplash.background" android:value="passthrough-contextual"/>':''}
  <activity android:name=".LauncherActivity" android:exported="true" android:screenOrientation="landscape" android:alwaysRetainTaskState="true">
   ${applicationMode}
   <intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/><category android:name="com.oculus.intent.category.${mode==='immersive'?'VR':'2D'}"/></intent-filter>
  </activity>
  <activity android:name=".BrowserActivity" android:exported="false" android:screenOrientation="landscape" android:alwaysRetainTaskState="true">
   ${applicationMode}
   <meta-data android:name="android.support.customtabs.trusted.DEFAULT_URL" android:value="@string/launch_url"/>
   <meta-data android:name="android.support.customtabs.trusted.FALLBACK_STRATEGY" android:value="none"/>
  </activity>
  <activity android:name="com.meta.androidbrowserhelper.trusted.FocusActivity" android:exported="false"/>
  ${local?'<service android:name=".LocalService" android:exported="false" android:foregroundServiceType="specialUse"><property android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE" android:value="Serve bundled app content on device loopback while its browser session is active"/></service>':''}
 </application>
</manifest>\n`,
  [javaBase+'LauncherActivity.java']:`package ${pkg};
import android.app.Activity;import android.os.Bundle;import android.content.Intent;import android.net.Uri;import android.widget.TextView;
public final class LauncherActivity extends Activity {
 @Override public void onCreate(Bundle state) {super.onCreate(state);try {
  Intent route=new Intent(Intent.ACTION_VIEW).setClassName("com.oculus.browser",${JSON.stringify(mode==='immersive'?'com.oculus.browser.WebXRCustomTabActivity':'com.google.android.apps.chrome.IntentDispatcher')});
  if(getPackageManager().resolveActivity(route,0)==null)throw new IllegalStateException("A compatible headset browser is required for this start mode.");
  Uri url=AppLaunch.url(this);
  // The public helper requires NEW_TASK; avoid its restart path dropping a child-activity launch.
  startActivity(new Intent(this,BrowserActivity.class).setData(url).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
 } catch(Exception e) {TextView error=new TextView(this);error.setText("Could not start app: "+e.getMessage());setContentView(error);} }
}
`,
  [javaBase+'BrowserActivity.java']:`package ${pkg};
import android.net.Uri;
public final class BrowserActivity extends com.meta.androidbrowserhelper.trusted.LauncherActivity {
 @Override protected com.meta.androidbrowserhelper.trusted.TwaLauncher.FallbackStrategy getFallbackStrategy() {
  return (context,builder,provider,done) -> {android.widget.TextView error=new android.widget.TextView(this);error.setText("The headset browser could not launch this app in its selected mode. No fallback was opened.");setContentView(error);};
 }
 @Override protected Uri getLaunchingUrl() {try {return AppLaunch.url(this);}catch(Exception e){throw new IllegalStateException("Local app content unavailable",e);}}
}
`,
  [javaBase+'AppLaunch.java']:`package ${pkg};
import android.app.Activity;import android.net.Uri;
final class AppLaunch {static Uri url(Activity activity) throws Exception {return Uri.parse(${local?'LocalService.ready(activity)+'+JSON.stringify(query):JSON.stringify(remote)});}}
`,
 };
 if(local) {
  for(const name of ['LocalContent','LocalService'])files[javaBase+name+'.java']=java[name].replace('package app.template;','package '+pkg+';');
  const names=Object.keys(o.assets?.built?.files??{}).filter(name=>name.startsWith('app/')).map(name=>name.slice(4));
  if(names.some(name=>!name||name.includes('\\')||name.split('/').some(s=>!s||s==='.'||s==='..')))throw Error('Invalid bundled content inventory');
  files[base+'assets/app-assets.json']=JSON.stringify(names);
 }
 if(o.iconBytes)files[base+'res/drawable/app_icon.png']=o.iconBytes;
 for(const [name,bytes] of Object.entries(files)) {const file=path.join(dir,name);await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,bytes,{flag:'wx'});}
 return {mode,content};
}
