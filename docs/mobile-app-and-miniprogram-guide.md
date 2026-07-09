# VOC Recognition Mobile App and Mini Program Guide

This project can be delivered in three practical ways:

1. PWA mobile app: fastest, no app store review, installed from a browser.
2. Android APK: suitable when users need a real install package.
3. WeChat Mini Program: best done with a `web-view` wrapper around the hosted web app.

## Recommended Route

Use the PWA first. It keeps the current recognition engine, molecule models, and databases unchanged. The same hosted web page can also be reused inside a WeChat Mini Program `web-view`.

## Option A: PWA Mobile App

### What has been added

- `manifest.webmanifest`
- `sw.js`
- `assets/icons/icon-192.png`
- `assets/icons/icon-512.png`
- mobile web-app meta tags in `index.html`

### How to publish

1. Upload the full portable folder to an HTTPS website.
2. Keep all files in the same folder:
   - `index.html`
   - `styles.css`
   - `app-ui.css`
   - `app.js`
   - `voc_color_range_database.js`
   - `mixed_color_range_database.js`
   - `molecule_models.js`
   - `manifest.webmanifest`
   - `sw.js`
   - `assets/icons/icon-192.png`
   - `assets/icons/icon-512.png`
3. Open the HTTPS URL on a phone.
4. Android Chrome/Edge: tap menu, then `Add to Home screen` or `Install app`.
5. iPhone Safari: tap share, then `Add to Home Screen`.

### Important note

PWA installation requires HTTPS or localhost. Opening `index.html` directly from a local file works as a web page, but it cannot fully install as a PWA.

## Option B: Android APK

Use this when you want to send an `.apk` file.

Recommended packaging tool: Capacitor.

Basic process:

1. Install Node.js and Android Studio.
2. Create a Capacitor project.
3. Copy this web app into the Capacitor `www` folder.
4. Run:

```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init VOCFingerprint com.example.vocfingerprint --web-dir www
npx cap add android
npx cap copy android
npx cap open android
```

5. In Android Studio, build a debug APK for internal testing or a signed release APK for distribution.

APK is more work than PWA, but it does not require the user to install from a browser menu.

## Option C: WeChat Mini Program

There are two approaches.

### Recommended: Mini Program web-view wrapper

This keeps the current web app unchanged.

Requirements:

1. A registered WeChat Mini Program account.
2. A verified HTTPS domain.
3. The domain must be configured as a Mini Program business domain in the WeChat Mini Program admin console.
4. The web app must be uploaded to that HTTPS domain.

Then use the provided template folder:

`wechat-miniprogram-webview`

Change the placeholder URL in:

`wechat-miniprogram-webview/pages/index/index.js`

to your real HTTPS URL.

### Alternative: Native Mini Program rewrite

Rewrite the app with WXML/WXSS/JS and Mini Program canvas APIs. This is more complex because the current app uses browser DOM, canvas, image upload, local caching, and service-worker style behavior. Use this route only if WeChat review does not allow your target web-view use case.

## End-User Manual

### Recognition

1. Open the installed app, PWA, or Mini Program.
2. Upload the fumed-stage image.
3. Upload the after-air image from the same sample.
4. Confirm that 3 dots are located on each image.
5. If needed, tap `Clear Points` and manually select the three dot centers.
6. Tap `Identify Gas`.
7. Read the result, match distance, gas metadata, 3D molecule model, 2D structure, and RGB/Hue range table.

### Reference Library

The built-in databases are already included. Manual reference saving is optional.

To add a local reference:

1. Enter the gas name.
2. Upload the reference fumed image.
3. Upload the reference after-air image.
4. Save the reference.

### Sharing

For browser use, send the portable ZIP.

For phone installation, publish the folder to HTTPS and send the URL.

For Mini Program use, publish the hosted web app and submit the Mini Program wrapper for review.
