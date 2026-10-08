# MV Oxygen Trading — Windows app

An Electron wrapper that opens `https://mv-oxygen-trading.vercel.app/` as a
desktop app with its own icon. Like the Android app, it shows the live site,
so it updates whenever the website does.

## Getting the .exe

GitHub builds it — you don't need Node or build tools on your PC:

1. Push to GitHub (the `desktop/` folder or the workflow triggers a build), or
   go to the repo's **Actions** tab → **Build Windows EXE** → **Run workflow**.
2. When it finishes, download **`MV-Oxygen-Trading.exe`** from the run's
   artifacts (or the download website if it was added there).

## Running it

1. Double-click **`MV-Oxygen-Trading.exe`** — it's **portable**, no install.
2. Windows SmartScreen may say *"Windows protected your PC"* because the app
   is **unsigned**. Click **More info → Run anyway**. (Signing it away needs a
   paid code-signing certificate.)

## Notes

- It's a ~80–90 MB file because Electron bundles its own browser engine.
- "Continue with Google" may still be refused by Google inside desktop apps;
  **email + password login works**.
- Change the URL in `main.js` (`START_URL`), the name/version in
  `package.json`, or the icon in `build/icon.ico`, then rebuild.
