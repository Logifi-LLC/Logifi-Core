# Page corner capture (Digifi / Plat)

Mobile and desktop logbook photo upload runs optional page detection before upload. OpenCV.js and jscanify load **only** on capture surfaces (never on marketing pages).

## Assets

- **OpenCV.js**: copied on `pnpm install` from `@techstark/opencv-js` (Apache-2.0) to `public/opencv/opencv.js` (~13 MB). Served same-origin for Capacitor iOS webview.
- **jscanify** (MIT): perspective warp on the main thread after detection.

## Local batch harness

Compare raw vs cropped output on your own photos (never commit logbook images):

```bash
cd logifi.web
pnpm page-corner-harness -- /path/to/folder
```

Writes `*-cropped.jpg` beside each source JPEG/PNG. Requires `pnpm install` (OpenCV copy).

## Dev UI

In development: `/dev/page-corner-harness` (synthetic page only).

## Detection

- Web Worker + downscaled frame (~1280 px edge).
- 4s timeout; silent fallback to the original file.
- Review step: cropped preview, corner adjust, or original photo.
- **Spread / side:** capture flows pass `left` or `right` so the inner edge follows the binding gutter (darkest band in the middle 30–70% of the frame). Wide spreads split at the gutter; low gutter confidence biases the inner edge outward ~2.5% of width so columns near the fold are kept. Desktop uploads without a side use plain detection.