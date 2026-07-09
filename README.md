# VOC Two-Stage Color Fingerprint Recognition

Open `index.html` to use the app. The program identifies VOCs with a three-dot colorimetric array by pairing a fumed-stage image and an after-air image, then matching RGB/Hue fingerprints against the built-in range databases.

The portable web version includes:

- `voc_color_range_database.js` for single-gas recognition
- `mixed_color_range_database.js` for binary-mixture recognition
- `molecule_models.js` for 3D ball-and-stick molecular models

## Workflow

1. Upload the unknown sample image for the fumed stage.
2. Upload the corresponding after-air image from the same sample.
3. Check that each image has 3 located dots. If auto-location is inaccurate, click `Clear Points` and manually click the three dot centers.
4. Click `Identify Gas`.
5. A valid result is shown only when the two stages form a strongly paired fingerprint.

## Strict Pairing Rule

The app requires both images. A single image is not enough. If the fumed-stage image comes from one gas and the after-air image comes from another gas, the app rejects the pair and does not show detailed gas information.

For binary mixtures, the app checks the 28 two-component combinations and uses a joint two-stage validation rule to prevent a mixture from being incorrectly captured by a single-gas result.

## Black Background Calibration

The app estimates the black background from each uploaded image, samples the local background around each dot, and uses background-corrected RGB values for recognition. This helps reduce camera and lighting differences.

## Files Required for Sharing

Keep these files in the same folder:

- `index.html`
- `styles.css`
- `app-ui.css`
- `app.js`
- `voc_color_range_database.js`
- `mixed_color_range_database.js`
- `molecule_models.js`

Open `index.html` with Chrome or Edge after extracting the folder.
