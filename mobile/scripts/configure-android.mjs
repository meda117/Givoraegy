#!/usr/bin/env node
/**
 * Configures a generated Capacitor Android project for GIVORA Store or GIVORA Admin:
 * - Installs crisp brand launcher icons across all mipmap densities + #09090B background
 * - Adds Android 13+ POST_NOTIFICATIONS permission + default FCM channel metadata
 * - Patches MainActivity.java to register high-importance Notification Channels on launch
 *   so closed-app push notifications always ring, vibrate, and show heads-up banners
 * - Optionally copies google-services.json when provided for native FCM
 */
import fs from 'fs';
import path from 'path';

const mode = process.argv[2]; // 'store' | 'admin'
if (mode !== 'store' && mode !== 'admin') {
  console.error('Usage: node configure-android.mjs <store|admin>');
  process.exit(1);
}

const isAdmin = mode === 'admin';
const rootDir = path.resolve(process.cwd(), '..');
const androidDir = path.resolve(process.cwd(), 'android');
const appDir = path.join(androidDir, 'app');
const resDir = path.join(appDir, 'src', 'main', 'res');
const manifestPath = path.join(appDir, 'src', 'main', 'AndroidManifest.xml');

const packageName = isAdmin ? 'com.givoraegy.admin' : 'com.givoraegy.store';
const customScheme = isAdmin ? 'givora-admin' : 'givora';
const channelId = isAdmin ? 'givora_admin_alerts' : 'givora_high_priority';
const channelName = isAdmin ? 'تنبيهات الطلبات والتقييمات — GIVORA' : 'إشعارات وعروض جيفورا — GIVORA';
const iconSource = path.join(rootDir, 'public', isAdmin ? 'admin-icon-512.png' : 'icon-512.png');

// 1. Copy brand icons into all Android mipmap folders
const mipmapFolders = [
  'mipmap-mdpi',
  'mipmap-hdpi',
  'mipmap-xhdpi',
  'mipmap-xxhdpi',
  'mipmap-xxxhdpi',
];

if (fs.existsSync(iconSource)) {
  for (const folder of mipmapFolders) {
    const dir = path.join(resDir, folder);
    fs.mkdirSync(dir, { recursive: true });
    for (const fileName of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
      fs.copyFileSync(iconSource, path.join(dir, fileName));
    }
  }
  // Remove vector foreground override if present so PNG icon renders cleanly
  const anydpi = path.join(resDir, 'mipmap-anydpi-v26');
  if (fs.existsSync(anydpi)) {
    for (const f of fs.readdirSync(anydpi)) {
      const fp = path.join(anydpi, f);
      let content = fs.readFileSync(fp, 'utf8');
      if (content.includes('@drawable/ic_launcher_foreground')) {
        content = content.replace(/@drawable\/ic_launcher_foreground/g, '@mipmap/ic_launcher_foreground');
        fs.writeFileSync(fp, content, 'utf8');
      }
    }
  }
  // Set luxury #09090B icon background color
  const bgPath = path.join(resDir, 'values', 'ic_launcher_background.xml');
  fs.mkdirSync(path.dirname(bgPath), { recursive: true });
  fs.writeFileSync(
    bgPath,
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#09090B</color>\n</resources>\n`,
    'utf8'
  );
  console.log(`[GIVORA Android] Installed ${isAdmin ? 'Admin Gold' : 'Store'} icons.`);
}

// 2. Patch AndroidManifest.xml with POST_NOTIFICATIONS + FCM default channel + color
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');

  if (!manifest.includes('android.permission.POST_NOTIFICATIONS')) {
    manifest = manifest.replace(
      '<uses-permission android:name="android.permission.INTERNET" />',
      `<uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />\n    <uses-permission android:name="android.permission.VIBRATE" />`
    );
  }

  if (!manifest.includes(`android:scheme="${customScheme}"`)) {
    manifest = manifest.replace(
      '</activity>',
      `            <intent-filter>\n                <action android:name="android.intent.action.VIEW" />\n                <category android:name="android.intent.category.DEFAULT" />\n                <category android:name="android.intent.category.BROWSABLE" />\n                <data android:scheme="${customScheme}" android:host="auth-callback" />\n            </intent-filter>\n        </activity>`
    );
  }

  if (!manifest.includes('default_notification_channel_id')) {
    manifest = manifest.replace(
      '</application>',
      `        <meta-data\n            android:name="com.google.firebase.messaging.default_notification_channel_id"\n            android:value="${channelId}" />\n        <meta-data\n            android:name="com.google.firebase.messaging.default_notification_icon"\n            android:resource="@mipmap/ic_launcher" />\n    </application>`
    );
  }

  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log(`[GIVORA Android] Patched AndroidManifest.xml for channel=${channelId}, scheme=${customScheme}://auth-callback.`);
}

// 3. Patch MainActivity.java to create High-Importance Android Notification Channel on startup
const packagePath = path.join(appDir, 'src', 'main', 'java', ...packageName.split('.'));
const mainActivityPath = path.join(packagePath, 'MainActivity.java');
if (fs.existsSync(mainActivityPath)) {
  const mainActivitySource = `package ${packageName};

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        createHighPriorityNotificationChannels();
        optimizeWebViewPerformance();
    }

    private void optimizeWebViewPerformance() {
        try {
            if (getBridge() == null) return;
            WebView webView = getBridge().getWebView();
            if (webView == null) return;
            webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
            webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
            WebSettings settings = webView.getSettings();
            settings.setCacheMode(WebSettings.LOAD_DEFAULT);
            settings.setDomStorageEnabled(true);
            settings.setDatabaseEnabled(true);
            settings.setLoadsImagesAutomatically(true);
        } catch (Exception ignored) {
            // Keep default WebView behavior if device restricts any setting
        }
    }

    private void createHighPriorityNotificationChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager == null) return;

            AudioAttributes audioAttr = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();

            NotificationChannel primary = new NotificationChannel(
                "${channelId}",
                "${channelName}",
                NotificationManager.IMPORTANCE_HIGH
            );
            primary.setDescription("إشعارات جيفورا الفورية");
            primary.enableVibration(true);
            primary.setVibrationPattern(new long[]{0, 220, 120, 220});
            primary.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION), audioAttr);
            primary.setShowBadge(true);
            manager.createNotificationChannel(primary);
        }
    }
}
`;
  fs.writeFileSync(mainActivityPath, mainActivitySource, 'utf8');
  console.log(`[GIVORA Android] Wrote MainActivity.java with IMPORTANCE_HIGH channel.`);
}

// 3b. Auto-increment versionCode per CI build so Android always accepts the new APK as an upgrade
const versionCode = parseInt(process.env.APP_VERSION_CODE || '', 10);
const appGradlePath = path.join(appDir, 'build.gradle');
if (Number.isFinite(versionCode) && versionCode > 0 && fs.existsSync(appGradlePath)) {
  let gradle = fs.readFileSync(appGradlePath, 'utf8');
  gradle = gradle
    .replace(/versionCode\s+\d+/, `versionCode ${versionCode}`)
    .replace(/versionName\s+"[^"]*"/, `versionName "1.0.${versionCode}"`);
  fs.writeFileSync(appGradlePath, gradle, 'utf8');
  console.log(`[GIVORA Android] Set versionCode=${versionCode}, versionName=1.0.${versionCode}.`);
}

// 4. Copy google-services.json if present in mobile/google-services.json
const gsSource = path.join(process.cwd(), 'google-services.json');
const gsDest = path.join(appDir, 'google-services.json');
if (fs.existsSync(gsSource)) {
  let packages = [];
  try {
    const json = JSON.parse(fs.readFileSync(gsSource, 'utf8'));
    packages = (json.client || []).map((c) => c?.client_info?.android_client_info?.package_name).filter(Boolean);
  } catch {
    console.warn('[GIVORA Android] WARNING: google-services.json is not valid JSON — skipping FCM config.');
  }
  if (packages.includes(packageName)) {
    fs.copyFileSync(gsSource, gsDest);
    console.log(`[GIVORA Android] Copied google-services.json (${packageName}) into android/app/ for Native FCM!`);
  } else if (packages.length) {
    console.warn(
      `[GIVORA Android] WARNING: google-services.json has no client for ${packageName} (found: ${packages.join(', ')}). ` +
        'Building without FCM config — register this package in Firebase and re-download google-services.json.'
    );
  }
} else {
  console.log('[GIVORA Android] Note: mobile/google-services.json not found — building APK without FCM file.');
}
