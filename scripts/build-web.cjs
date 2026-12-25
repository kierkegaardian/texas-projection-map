// @ts-check

/**
 * Deterministically assembles the Capacitor web directory.
 *
 * Keep this explicit: copying the whole repository data tree previously shipped
 * scratch files and unused vendor bundles into every Android build.
 */
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { flagAssets } = require('./flag-assets.cjs');
const { bundleCore } = require('./bundle-core.cjs');
const { resolveOutputDirectory } = require('./build-output.cjs');

const root = path.resolve(__dirname, "..");
const maxBytes = Number(process.env.TXPROJ_MAX_WEB_BYTES || 40 * 1024 * 1024);
const requiredFiles = [
    "geodesic-geometry.js",
    "help-tips.js",
    "country-keyboard.js",
    "viewport-resize.js",
    "compare-divider.js",
    "startup.js",
    "container-path.js",
    "index.html", "style.css", "map-panels.css", "app.js", "country-stats-data.js", "custom-cities-data.js", "data.js",
    "geodesic-tools.js", "gpu-raster.js", "raster-mesh.js", "vector-geometry.js", "gpu-program.js", "gpu-lines.js", "line-layer-renderer.js", "gpu-vector.js", "map-composition.js", "container-boundary.js", "boundary-hover.js", "layers-config.js", "layers-core.js", "layers-overlays.js",
    "layers.js", "learning-content.js", "learning-storage.js", "learning-backup.js", "learning-profiles.js", "learning-profile-ui.js", "learning-backup-ui.js", "learning-worksheet-share.js", "learning-worksheet.js", "learning-ui.js", "map-share-state.js", "map-export.js", "pin-info.js", "quiz-flags-data.js", "quiz-flags.js", "quiz-geometry.js", "quiz.js", "raster-layer.js",
    "roads-data.js", "shape-picker.js", "topo-3d.js", "ui.js", "view-modes.js", "lesson-setup.js", "map-panels.js", "place-labels.js", "path-cache.js", "cursor-readout.js", "warp-geometry.js",
    "warp-invert.js", "warp-utils.js", "warp-projector.js", "warp-coordinate-cache.js", "warp-state.js", "warp-analysis.js", "warp-mesh.js", "warp-mesh-bytes.js", "warp-mesh-wasm.js", "projection-worker.js", "worker-tasks.js", "projection-jobs.js", "map-request.js", "warp.js", "frame-work.js", "viewport.js", "weather.js", "world.json", "states.json", "texas.json",
    "overlay-projection.js", "overlay-worker.js", "stroke-geometry.js", "feature-registry.js", "city-layout.js", "line-detail.js", "city-data.js", "county-data.js", "place-search.js", "place-search-worker.js", "tx_counties.json", "vendor/d3.v7.min.js", "vendor/three.min.js", "data/blue_marble_2048.png",
    "data/country_stats.json", "data/custom_cities.json", "data/gebco_bathy_2048x1024_8bit.jpg",
    "data/ne_10m_populated_places_simple.json", "data/ne_110m_geography_regions_elevation_points.json",
    "data/ne_110m_lakes.json", "data/ne_110m_populated_places_simple.json",
    "data/ne_110m_rivers_lake_centerlines.json", "data/ne_50m_populated_places_simple.json",
    "data/topography_2048x1024.jpg", "data/topography_5400.jpg",
    ...flagAssets(root)
];
const forbiddenPaths = ["data/_junk", "layers-data.js", "vendor/three.module.min.js", "playwright.config.js", "vitest.config.js"];

function outputDirectory() {
    const flagIndex = process.argv.indexOf("--out-dir");
    const requested = flagIndex === -1 ? "www" : process.argv[flagIndex + 1];
    return resolveOutputDirectory(root, requested);
}

/** @param {string} relativePath @param {string} output */
function copy(relativePath, output) {
    const source = path.join(root, relativePath);
    if (!fs.existsSync(source)) throw new Error(`Missing runtime asset: ${relativePath}`);
    const destination = path.join(output, relativePath);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(source, destination);
}

/** @param {string} directory @returns {number} */
function walkSize(directory) {
    let total = 0;
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const fullPath = path.join(directory, entry.name);
        if (entry.isDirectory()) total += walkSize(fullPath);
        else if (entry.isFile()) total += fs.statSync(fullPath).size;
    }
    return total;
}

/** @param {string} output */
function verify(output) {
    for (const relativePath of requiredFiles) {
        if (!fs.existsSync(path.join(output, relativePath))) throw new Error(`Build omitted required file: ${relativePath}`);
    }
    for (const relativePath of forbiddenPaths) {
        if (fs.existsSync(path.join(output, relativePath))) throw new Error(`Build included forbidden path: ${relativePath}`);
    }
    const size = walkSize(output);
    if (size > maxBytes) throw new Error(`Web build is ${(size / 1024 / 1024).toFixed(1)} MiB; budget is ${(maxBytes / 1024 / 1024).toFixed(1)} MiB`);
    return size;
}

function main() {
    const meshHash = createHash('sha256').update(fs.readFileSync(path.join(root,'native/warp-mesh.c'))).digest('hex');
    const builderHash = createHash('sha256').update(fs.readFileSync(path.join(root,'scripts/build-mesh.cjs'))).digest('hex');
    if (!fs.readFileSync(path.join(root,'warp-mesh-bytes.js'),'utf8').startsWith(`// Generated by scripts/build-mesh.cjs; source-sha256: ${meshHash}\n// builder-sha256: ${builderHash}\n`)) {
        throw new Error('Mesh source or compiler settings changed; run npm run build:mesh before packaging.');
    }
    if (!Number.isFinite(maxBytes) || maxBytes <= 0) throw new Error("TXPROJ_MAX_WEB_BYTES must be a positive number");
    const bundle = process.env.TXPROJ_BUNDLE_CORE ?? '1';
    if (bundle !== '0' && bundle !== '1') throw new Error('TXPROJ_BUNDLE_CORE must be 0 or 1');
    const output = outputDirectory();
    fs.rmSync(output, { recursive: true, force: true });
    fs.mkdirSync(output, { recursive: true });
    for (const relativePath of requiredFiles) copy(relativePath, output);
    if (bundle === '1') bundleCore(output);
    const size = verify(output);
    process.stdout.write(`Built ${path.relative(root, output) || "."} (${(size / 1024 / 1024).toFixed(1)} MiB)\n`);
}

main();
