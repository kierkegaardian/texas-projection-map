# The Texas Projection

**Live Demo:** <https://kierkegaardian.github.io/texas-projection-map/>

**The Texas Projection** is an interactive cartographic experiment that warps the entire globe into the geographic boundary of Texas (or any other shape). Unlike standard projections that aim for accuracy, this projection aims for maximum "Texas-ness."

## 🚀 Key Features

### 1. The Core Projection
- **Distorted Worldview:** Mathematically maps Longitude [-180, 180] and Latitude [-90, 90] to the bounding box of Texas.
- **Dynamic Morphing:** A slider to transition between a standard flat world and the Texas-shaped distortion.
- **Spherical Warping:** Supports multiple base projections, including **Orthographic (Globe)**, allowing you to squash a 3D sphere into the state borders.

### 2. Interactive Tools
- **World Rotation:** Spin the globe inside the container to decide which continent lands in the Panhandle or the Gulf Coast.
- **Texas-Space Geocoding:** Click any point on the distorted map to see its "Texas Address" (mapped Lat/Lon).
- **Distance Ruler:** Measure real-world miles between two points, even through the distortion.
- **Search & Zoom:** Search for countries or major global cities and zoom directly to their warped location.

### 3. Visualizations & Analysis
- **Texas County Overlay:** When projecting into Texas, see all 254 counties as a background grid.
- **Reverse Geocoding (County-Level):** Click any location to see which Texas county it corresponds to (e.g., "Paris is in San Antonio's Bexar County").
- **Advanced Color Modes:** Switch between Country Colors, Distortion Heatmap, and **Population Heatmap**.

### 4. Customization
- **Universal Container:** Warp the world into any US State or any World Country by selection or by clicking the map.
- **Themes:** Modern Dark, Texas Vintage (Parchment), Lone Star Flag, and Night Lights.

### 5. Portability
- **Offline Learner Profiles:** Keep lesson progress, quiz streaks, and Field Notebook entries separate on the current device without an account; reopen a saved entry to restore its pin and associated lesson map preset.
- **Learner Backup:** Download a JSON backup of all learners. Import previews its contents and adds copies without replacing existing learners. On Android, export opens the system share sheet.
- **Saved-Pin Practice:** Use **Quiz Saved Pins** in the Field Notebook, or select **Saved Pins (Field Notebook)** in Practice, to quiz locations saved by the active learner.
- **Offline Flag Practice:** Country, state, and mixed quizzes use bundled flag images for all 232 existing country/state features.
- **Printable Field Notebook:** Preview student or answer-key worksheets offline, optionally blank out place labels, add writing prompts, and use a standard browser's print dialog to print or save PDF.
- **Android Worksheet Sharing:** Export the current worksheet as a self-contained offline HTML file through Android's native share sheet. Save/send it, or open it in a browser to print or save as PDF; direct in-app Android printing is not provided.
- **Map Sharing:** Copy a URL containing the current map settings, or export the vector map as SVG or PNG with those settings in the file metadata. Compare mode exports both sides. A local Android or localhost URL only works where that app or server is available.
- **Map Inspection:** Tap a country, city or pin to lock its details. Keyboard users can browse countries and cities with arrow keys, move the compare divider with arrow keys, and open control help with Enter or Space.

GeoJSON upload, a solar terminator, and one-click alignment with real Texas were
previously advertised here, but no current UI or handler was found in the source
audit of 2026-09-05. They are unimplemented or unverified roadmap candidates and
are outside the required performance rebuild.

Satellite, 2D topography, and 3D terrain modes are experimental.

## 🛠️ Tech Stack
- **D3.js (v7):** Geographic math and SVG rendering.
- **GeoJSON:** Geographic boundary data.
- **HTML5/CSS3:** Responsive sidebar UI.

## Offline + Android Asset Notes
- All required JS libraries for map rendering are local (`vendor/d3.v7.min.js`, `vendor/three.min.js`). Packaged builds combine the deferred app scripts into `app.bundle.js` by default; set `TXPROJ_BUNDLE_CORE=0` for a separate-script diagnostic build. Android WebView needs no CDN for these assets.
- Additional map/city/road data are also bundled as local assets (`layers-*.js`, `data/*.json`, `roads-data.js`, `custom-cities-data.js`) where possible.
- Worksheet export uses the official Capacitor Filesystem and Share plugins. It writes a replaceable HTML file to the app cache, then opens Android's share sheet; it does not request broad storage permissions.
- Android geolocation features still require network:
  - Reverse geocode (`pin-info.js`) uses Nominatim.
  - Weather (`weather.js`) uses NOAA/Open-Meteo.

## 📂 Project Structure
- `index.html`: UI Structure and Sidebar.
- `style.css`: Modern and Vintage themes.
- `app.js`: Map orchestration and interaction handlers.
- `warp-projector.js` / `projection-worker.js`: Shared projection math and background geometry calculation.
- `data.js`: Bundled geographic data for Texas, US States, and World Countries.

## 📖 Usage
Run a local server; the projection worker requires an HTTP origin in desktop
browsers. The Android package supplies its own local origin and works offline:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000/`.

## ✅ Automated Tests

Unit tests (Vitest):

```bash
npm run test:unit
```

E2E tests (Playwright) against the built `/www` output:

```bash
# one-time (installs Chromium for Playwright)
npx playwright install chromium

npm run test:e2e
```

## Android Quick Start

To generate a testable APK quickly, use this order:

```bash
npm install
npm run android:bootstrap
npm run android:build:debug
```

Build environment note:

- The worker mesh kernel is bundled locally. After editing its C source or compiler
  settings, regenerate it with `npm run build:mesh`; ordinary web/Android builds do
  not require Clang.
- Java 17 (or 21) should be active for the current Gradle + Capacitor toolchain.
- `java -version` must not report Java 25+ (not yet compatible with this local native toolchain).

For iterative runs after bootstrap:

```bash
npm run android:sync
npm run android:open
# or direct CLI
npm run android:run
```

Debug/release APK via CLI:

```bash
npm run android:build:debug
npm run android:install:debug
npm run android:build:release
```

With an emulator or device attached, run the focused native worksheet-share smoke:

```bash
npm run android:test:worksheet-share
```

The smoke requires exactly one attached API 26+ target (or `ANDROID_SERIAL`), intercepts the chooser before recipient selection, then verifies the chooser intent, read grant, FileProvider URI, and offline HTML attachment. Selecting a real recipient remains a physical-device check.

Quick local checks before packaging:

```bash
python3 -m http.server 8000
# Confirm sidebar open/close, city overlays, and map interactions on mobile layout size.
```

If Android Studio is open, click **Run** to build and sideload a debug APK.

## Menu + Layout Quirks to Watch This Week
- Menu should start hidden on screens <=720px (`isCompactViewport()`), and the ☰ toggle stays fixed at the top-left with `safe-area` support.
- If testing on Android, verify the toggle/collapsible sidebar and map controls both still respond in portrait.
- If city quiz appears empty on startup, ensure local city data source is present and not blocked (`custom-cities-data.js` is loaded before `quiz.js`).

## Quick troubleshooting
- If overlays fail to render offline, re-check `index.html` script order for local assets and `app.js` fallback logs.

## Data & Asset Attribution

See [DATA_LICENSES.md](DATA_LICENSES.md) and [data/flags/NOTICE.md](data/flags/NOTICE.md) for dataset, imagery, flag, and library licenses.

## License

MIT License — see [LICENSE](LICENSE).
