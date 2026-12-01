import fs from 'node:fs/promises';
import path from 'node:path';

const xml = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const androidString = value => xml('"' + String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r/g, '\\r').replace(/\n/g, '\\n') + '"');

/** A fixed Android template; only validated identity and escaped display strings are substituted. */
export async function createEmbeddedProject(dir, o) {
 if (!/^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/.test(o.packageId) || !/^\d+\.\d+\.\d+$/.test(o.version) || !Number.isSafeInteger(o.versionCode)) throw Error('Invalid embedded Android identity');
 const files = {
  'settings.gradle': `pluginManagement { repositories { google(); mavenCentral(); gradlePluginPortal() } }
dependencyResolutionManagement { repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS); repositories { google(); mavenCentral() } }
rootProject.name = 'EmbeddedApp'
include ':app'
`,
  'build.gradle': `plugins { id 'com.android.application' version '8.13.2' apply false }\n`,
  'gradle.properties': 'android.useAndroidX=true\norg.gradle.jvmargs=-Xmx2048m\n',
  'app/build.gradle': `plugins { id 'com.android.application' }
android {
 namespace '${o.packageId}'
 compileSdk 36
 buildToolsVersion '36.1.0'
 defaultConfig { applicationId '${o.packageId}'; minSdk 24; targetSdk 36; versionCode ${o.versionCode}; versionName '${o.version}' }
 compileOptions { sourceCompatibility JavaVersion.VERSION_17; targetCompatibility JavaVersion.VERSION_17 }
}
dependencies { implementation 'androidx.webkit:webkit:1.14.0' }
`,
  'app/src/main/AndroidManifest.xml': `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
 <uses-permission android:name="android.permission.INTERNET" />
 <uses-feature android:name="android.hardware.vr.headtracking" android:version="1" android:required="false" />
 <application android:label="@string/app_name" android:theme="@android:style/Theme.Material.NoActionBar.Fullscreen" android:allowBackup="false" android:usesCleartextTraffic="false"${o.iconBytes ? ' android:icon="@drawable/app_icon"' : ''}>
  <activity android:name=".MainActivity" android:exported="true" android:screenOrientation="landscape" android:configChanges="orientation|screenSize|keyboardHidden">
   <intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter>
  </activity>
 </application>
</manifest>\n`,
  'app/src/main/res/values/strings.xml': `<resources><string name="app_name" formatted="false">${androidString(o.title)}</string></resources>\n`,
  [`app/src/main/java/${o.packageId.replaceAll('.', '/')}/MainActivity.java`]: `package ${o.packageId};
import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.net.Uri;
import androidx.webkit.WebViewAssetLoader;
import java.io.ByteArrayInputStream;

public final class MainActivity extends Activity {
 private WebView web;
 private static boolean local(Uri uri) {
  String path = uri.getPath();
  if (path == null || path.indexOf('\\\\') >= 0) return false;
  for (String segment : path.split("/")) if (segment.equals(".") || segment.equals("..")) return false;
  return "https".equals(uri.getScheme()) && "appassets.androidplatform.net".equals(uri.getHost()) && uri.getPort() == -1 && uri.getUserInfo() == null && path.startsWith("/app/");
 }
 @Override public void onCreate(Bundle state) {
  super.onCreate(state);
  WebViewAssetLoader loader = new WebViewAssetLoader.Builder().addPathHandler("/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
  web = new WebView(this);
  WebSettings settings = web.getSettings();
  settings.setJavaScriptEnabled(true);
  settings.setDomStorageEnabled(true);
  settings.setAllowFileAccess(false);
  settings.setAllowContentAccess(false);
  settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
  web.setWebChromeClient(new WebChromeClient());
  web.setWebViewClient(new WebViewClient() {
   @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
    Uri uri = request.getUrl();
    if (local(uri)) {
     WebResourceResponse response = loader.shouldInterceptRequest(uri);
     if (response != null) return response;
    }
    // Never fall through to network for a missing local asset, or expose the bundled source tree.
    if ("appassets.androidplatform.net".equals(uri.getHost())) return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", java.util.Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    return null;
   }
   @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) { return !local(request.getUrl()); }
  });
  setContentView(web);
  web.loadUrl("https://appassets.androidplatform.net/app/index.html?app-xr=enter");
 }
 @Override protected void onPause() { web.onPause(); super.onPause(); }
 @Override protected void onResume() { super.onResume(); if (web != null) web.onResume(); }
 @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
`,
 };
 if (o.iconBytes) files['app/src/main/res/drawable/app_icon.png'] = o.iconBytes;
 for (const [name, bytes] of Object.entries(files)) { const file = path.join(dir, name); await fs.mkdir(path.dirname(file), {recursive:true}); await fs.writeFile(file, bytes, {flag:'wx'}); }
}
