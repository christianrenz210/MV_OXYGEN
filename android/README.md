# MV Oxygen Trading — Android app

A thin Android wrapper (WebView) that opens
`https://mv-oxygen-trading.vercel.app/` as a full-screen app with its own
icon. It is **not** a separate copy of the site — it shows the live website,
so the app updates whenever the website does.

## Getting the APK

You don't need Android Studio or the SDK on your PC. GitHub builds it:

1. Push to GitHub (the `android/` folder or the workflow triggers a build), or
   go to the repo's **Actions** tab → **Build Android APK** → **Run workflow**.
2. When it finishes, open the repo's **Releases** page.
3. Download **`mv-oxygen-trading.apk`** from the newest release.

## Installing on a phone

1. Copy the `.apk` to the phone (or download it there).
2. Tap it. Android will ask to allow **"Install unknown apps"** for your
   browser or Files app — allow it, then install.
3. Open **MV Oxygen Trading** from the app drawer.

## What works

- The whole website, full screen, with the hardware back button.
- **GCash receipt upload** — pick a photo or take one with the camera.
- **Proof-of-delivery photos** and the **rider map** (camera + location
  permission are requested on first launch).

## Known limit: "Continue with Google"

Google **blocks** its sign-in inside embedded WebViews for security, so the
Google button opens in the phone's real browser instead. **Email + password
login works normally inside the app.** This is a Google policy, not a bug in
the app.

## Changing the URL or app details

- URL: `START_URL` in
  `app/src/main/java/com/mvoxygen/trading/MainActivity.java`.
- App name: `app/src/main/res/values/strings.xml`.
- Icon: `app/src/main/res/drawable/ic_launcher_foreground.xml` and the
  brand colour in `app/src/main/res/values/colors.xml`.
- Version: `versionCode` / `versionName` in `app/build.gradle`.

After any change, push and let the workflow rebuild, or build locally with
`gradle assembleDebug` (needs JDK 17 + the Android SDK).

## Note

This builds a **debug-signed** APK, which installs fine by sideloading. For
Google Play you would sign a release build with your own keystore.
