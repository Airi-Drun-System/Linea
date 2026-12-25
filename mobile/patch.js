'use strict';
// после «npx cap add android»: свой код Android, разрешения, «Поделиться», виджет, номер версии
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), app = path.join(root, 'android', 'app');
const src = path.join(__dirname, 'android'), java = path.join(app, 'src', 'main', 'java', 'com', 'vegasdev', 'linea');
for (const f of ['MainActivity.java', 'LineaPlugin.java', 'PlayService.java', 'LineaWidget.java', 'RustAudioCore.java', 'RustPlayback.java', 'RustPlaybackLabActivity.java']) fs.copyFileSync(path.join(src, f), path.join(java, f));
// значок для шторки и виджет: mobile/android/res ложится поверх res проекта
fs.cpSync(path.join(src, 'res'), path.join(app, 'src', 'main', 'res'), { recursive: true });

const must = (s, what) => { if (!s) throw new Error('не нашлось: ' + what); return s; };
const mf = path.join(app, 'src', 'main', 'AndroidManifest.xml');
let m = fs.readFileSync(mf, 'utf8');
if (!m.includes('android:windowSoftInputMode=')) m = m.replace('android:name=".MainActivity"','android:name=".MainActivity"\n            android:windowSoftInputMode="adjustResize"');
const perms = ['FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_MEDIA_PLAYBACK', 'POST_NOTIFICATIONS', 'WAKE_LOCK']
  .map((p) => `    <uses-permission android:name="android.permission.${p}" />`).join('\n');
m = must(m.includes('</manifest>') && m.replace('</manifest>', perms + '\n</manifest>'), 'manifest');
// «Поделиться → Linea» из SoundCloud, YouTube и браузера
const share = `            <intent-filter>
                <action android:name="android.intent.action.SEND" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="text/plain" />
            </intent-filter>
        </activity>
        <activity android:name=".RustPlaybackLabActivity" android:exported="false" android:launchMode="singleTop" />
        <service android:name=".PlayService" android:exported="false" android:foregroundServiceType="mediaPlayback" />
        <receiver android:name=".LineaWidget" android:exported="false">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/linea_widget_info" />
        </receiver>`;
must(m.includes('</activity>'), 'activity');
m = m.replace('</activity>', share);
fs.writeFileSync(mf, m);

const gf = path.join(app, 'build.gradle');
let g = fs.readFileSync(gf, 'utf8');
const code = Number(process.env.LN_BUILD) || 1, name = process.env.LN_VERSION || '0.0.1';
must(/versionCode \d+/.test(g) && /versionName "[^"]*"/.test(g), 'version');
g = g.replace(/versionCode \d+/, `versionCode ${code}`).replace(/versionName "[^"]*"/, `versionName "${name}"`);
// свой постоянный ключ подписи (путь из LN_KEYSTORE), чтобы новые APK вставали поверх старых
must(g.includes('android {'), 'android {');
g = g.replace('android {', `android {
    signingConfigs {
        debug {
            if (System.getenv("LN_KEYSTORE")) {
                storeFile file(System.getenv("LN_KEYSTORE"))
                storePassword "android"
                keyAlias "androiddebugkey"
                keyPassword "android"
            }
        }
    }`);
// MediaSession и плеер в шторке
must((g.match(/dependencies \{/g) || []).length === 1, 'dependencies');
g = g.replace('dependencies {', "dependencies {\n    implementation 'androidx.media:media:1.7.0'");
fs.writeFileSync(gf, g);
console.log('android пропатчен', code, name);
