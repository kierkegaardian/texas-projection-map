// app.js
(async function bootstrapTexasProjection() {
if (typeof d3 === "undefined") throw new Error("D3 not loaded");

const bootNoticeEl = document.getElementById("view-notice");
const dataCache = window.__txprojDataCache || (window.__txprojDataCache = {});
const scriptLoadCache = window.__txprojScriptLoadCache || (window.__txprojScriptLoadCache = new Map());

function setBootNotice(message) {
    if (!bootNoticeEl) return;
    bootNoticeEl.innerHTML = message || "";
    bootNoticeEl.style.display = message ? "block" : "none";
}

function readGlobalData(name) {
    if (typeof window === "undefined") return null;
    if (name === "texasData") return (typeof texasData !== "undefined" ? texasData : window.texasData) || null;
    if (name === "worldData") return (typeof worldData !== "undefined" ? worldData : window.worldData) || null;
    if (name === "statesData") return (typeof statesData !== "undefined" ? statesData : window.statesData) || null;
    if (name === "txCountiesData") return (typeof txCountiesData !== "undefined" ? txCountiesData : window.txCountiesData) || null;
    if (name === "citiesData") return (typeof citiesData !== "undefined" ? citiesData : window.citiesData) || null;
    return window[name] || null;
}

function loadScriptOnce(path) {
    if (scriptLoadCache.has(path)) return scriptLoadCache.get(path);
    const promise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = path;
        script.async = true;
        script.defer = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error(`Failed to load script: ${path}`));
        document.head.appendChild(script);
    });
    scriptLoadCache.set(path, promise);
    return promise;
}

async function loadJsonCached(cacheKey, path) {
    if (!dataCache[cacheKey]) {
        dataCache[cacheKey] = TexasStartup.loadData(path);
    }
    try {
        return await dataCache[cacheKey];
    } catch (err) {
        delete dataCache[cacheKey];
        throw err;
    }
}

async function ensureCoreMapData() {
    let texas = readGlobalData("texasData");
    let world = readGlobalData("worldData");
    let states = readGlobalData("statesData");

    if (!texas || !world || !states) {
        try {
            const [nextTexas, nextWorld, nextStates] = await Promise.all([
                texas ? Promise.resolve(texas) : loadJsonCached("texasDataPromise", "texas.json"),
                world ? Promise.resolve(world) : loadJsonCached("worldDataPromise", "world.json"),
                states ? Promise.resolve(states) : loadJsonCached("statesDataPromise", "states.json")
            ]);
            texas = texas || nextTexas;
            world = world || nextWorld;
            states = states || nextStates;
            if (texas) window.texasData = texas;
            if (world) window.worldData = world;
            if (states) window.statesData = states;
        } catch {
            await loadScriptOnce("data.js");
            texas = texas || readGlobalData("texasData");
            world = world || readGlobalData("worldData");
            states = states || readGlobalData("statesData");
        }
    }

    if (!texas || !world || !states) {
        throw new Error("Map data missing. Unable to load texas/world/states datasets.");
    }

    return {
        texasData: texas,
        worldData: world,
        statesData: states,
        txCountiesData: readGlobalData("txCountiesData")
    };
}

setBootNotice("Loading map data...");
const coreMapData = await ensureCoreMapData();
setBootNotice("");

const mapDiv = document.getElementById("map"), topoDiv = document.getElementById("topo-3d"), mapContainer = document.getElementById("map-container");
const compareHandle = document.getElementById("compare-handle");
const tooltip = d3.select("#tooltip"), distortionMetrics = d3.select("#distortion-metrics"), distortionCursor = d3.select("#distortion-cursor"), hoverInfo = d3.select("#hover-info"), coordsInfo = d3.select("#coords-info"), pinInfo = d3.select("#pin-info");
const sidebar = document.getElementById("sidebar");
const sidebarToggleButton = document.getElementById("toggle-sidebar-btn");
const sidebarCloseButton = document.getElementById("sidebar-close-btn");
const sidebarBackdrop = document.getElementById("sidebar-backdrop");
const zoomInButton = document.getElementById("btn-zoom-in");
const zoomOutButton = document.getElementById("btn-zoom-out");
const zoomResetButton = document.getElementById("btn-zoom-reset");
const perfDebugEl = document.getElementById("perf-debug");
const shapePickerPanel = document.getElementById("shape-picker");
const statsPanel = document.getElementById("stats");
const statsDisclosure = statsPanel ? TexasMapPanels.create({host:statsPanel,label:"Map information"}) : null;
const isAndroidUa = typeof navigator !== "undefined" && /android/i.test(navigator.userAgent || "");
const isAndroidCapacitor = typeof window !== "undefined" && !!window.Capacitor && typeof window.Capacitor.getPlatform === "function" && window.Capacitor.getPlatform() === "android";
const lowPowerMode = isAndroidUa || isAndroidCapacitor;
const urlParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
const gpu2dParam = urlParams ? urlParams.get("gpu2d") : null;
const perfDebugParam = urlParams ? urlParams.get("perfdebug") : null;
const useGpuRaster2d = gpu2dParam !== "0";
const useGpuVector = urlParams?.get("gpuvector") === "1";
const perfDebugEnabled = perfDebugParam === "1";
const CURSOR_UPDATE_MIN_MS = lowPowerMode ? 48 : 16;
/** @typedef {{clientX:number,clientY:number}|{coords:WarpPoint}} CursorInput */
const cursorReadout = TexasCursorReadout.create({intervalMs:CURSOR_UPDATE_MIN_MS,
    read:(/** @type {CursorInput} */ input)=>{
        if (!isWarpLikeMode(currentViewMode) || currentViewMode === "topo3d") return null;
        if ("coords" in input) return input.coords;
        const [mx,my] = d3.pointer(input,mainG.node());
        return getWorldCoordsForScreenXY(mx,my);
    },write:updateDistortionCursor});
if (lowPowerMode && document.body) document.body.classList.add("low-power-mode");
const perfDebugState = window.__txPerfDebugState || (window.__txPerfDebugState = {
    enabled: false,
    sections: {
        app: {},
        gpu: {},
        cpu: {}
    },
    lastRendered: "",
    lastLogged: ""
});

function formatPerfDebugValue(value) {
    if (value === null || typeof value === "undefined" || value === "") return "-";
    return String(value);
}

function buildPerfDebugSection(title, data, keys) {
    const lines = [title];
    keys.forEach(({ key, label }) => {
        lines.push(`${label}: ${formatPerfDebugValue(data[key])}`);
    });
    return lines.join("\n");
}

function renderPerfDebug(force = false) {
    if (!perfDebugEl) return;
    perfDebugEl.setAttribute("aria-hidden", String(!perfDebugState.enabled));
    if (!perfDebugState.enabled) {
        perfDebugEl.textContent = "";
        perfDebugState.lastRendered = "";
        return;
    }
    const app = perfDebugState.sections.app || {};
    const gpu = perfDebugState.sections.gpu || {};
    const cpu = perfDebugState.sections.cpu || {};
    const blocks = [
        buildPerfDebugSection("app", app, [
            { key: "mode", label: "mode" },
            { key: "interaction", label: "interaction" },
            { key: "renderPath", label: "path" },
            { key: "lowPowerMode", label: "low power" },
            { key: "gpu2d", label: "gpu2d" },
            { key: "zoom", label: "zoom" },
            { key: "preferredGridStep", label: "pref step" },
            { key: "fallbackGridStep", label: "fallback step" },
            { key: "gpuFailureReason", label: "gpu reason" }
        ]),
        buildPerfDebugSection("gpu", gpu, [
            { key: "action", label: "action" },
            { key: "sourceKind", label: "source" },
            { key: "step", label: "step" },
            { key: "meshTriangles", label: "triangles" },
            { key: "meshCache", label: "mesh cache" },
            { key: "failureReason", label: "failure" }
        ]),
        buildPerfDebugSection("cpu", cpu, [
            { key: "action", label: "action" },
            { key: "sourceKind", label: "source" },
            { key: "gridStep", label: "step" },
            { key: "triangleCount", label: "triangles" },
            { key: "cellCount", label: "cells" },
            { key: "renderSize", label: "size" }
        ])
    ];
    const text = blocks.join("\n\n");
    if (!force && text === perfDebugState.lastRendered) return;
    perfDebugEl.textContent = text;
    perfDebugState.lastRendered = text;
}

function updatePerfDebugSection(section, values) {
    if (!perfDebugState.enabled) return;
    if (!perfDebugState.sections[section]) perfDebugState.sections[section] = {};
    perfDebugState.sections[section] = {
        ...perfDebugState.sections[section],
        ...values
    };
    renderPerfDebug();
    const snapshot = JSON.stringify(perfDebugState.sections);
    if (snapshot !== perfDebugState.lastLogged) {
        perfDebugState.lastLogged = snapshot;
        console.info(`TexasPerf ${snapshot}`);
    }
}

function setPerfDebugEnabled(enabled) {
    perfDebugState.enabled = !!enabled;
    if (document.body) document.body.dataset.perfDebug = perfDebugState.enabled ? "1" : "0";
    renderPerfDebug(true);
}

window.TexasPerfDebug = {
    updateSection: updatePerfDebugSection,
    isEnabled: () => perfDebugState.enabled,
    getSnapshot() {
        return {
            app: { ...perfDebugState.sections.app },
            gpu: { ...perfDebugState.sections.gpu },
            cpu: { ...perfDebugState.sections.cpu }
        };
    },
    setEnabled: setPerfDebugEnabled
};
setPerfDebugEnabled(perfDebugEnabled);
let width = mapContainer.clientWidth, height = mapContainer.clientHeight;
const warpPaneInner = document.getElementById("warp-pane-inner");
const comparePaneInner = document.getElementById("compare-pane-inner");
if (!warpPaneInner || !comparePaneInner) throw new Error("Compare panes missing.");
const svg = d3.select(warpPaneInner).append("svg").attr("id", "warp-svg").attr("width", "100%").attr("height", "100%");
const compareSvg = d3.select(comparePaneInner).append("svg").attr("id", "compare-svg").attr("width", "100%").attr("height", "100%");
const mainG = svg.append("g");
const compareG = compareSvg.append("g");
const compareLayer = compareG.append("g").attr("id", "compare-layer");
const compareLandLayer = compareLayer.append("g").attr("id", "compare-land-layer");
const ghostLayer = mainG.append("g").attr("id", "ghost-layer").style("display", "none");
const rasterLayer = mainG.append("g").attr("id", "raster-layer");
const worldGroup = mainG.append("g").attr("id", "world-layer");
const gridLayer = worldGroup.append("g").attr("id", "grid-layer");
const landLayer = worldGroup.append("g").attr("id", "land-layer");
const heatmapLayer = worldGroup.append("g").attr("id", "heatmap-layer");
const countiesLayer = worldGroup.append("g").attr("id", "counties-layer");
const overlayLayer = worldGroup.append("g").attr("id", "overlay-layer");
if (new URLSearchParams(location.search).get('lineRenderer')==='gpu') worldGroup.node().after(overlayLayer.node());
const riversLayer = overlayLayer.append("g").attr("id", "rivers-layer");
const lakesLayer = overlayLayer.append("g").attr("id", "lakes-layer");
const roadsLayer = overlayLayer.append("g").attr("id", "roads-layer");
const citiesLayer = overlayLayer.append("g").attr("id", "cities-layer");
const peaksLayer = overlayLayer.append("g").attr("id", "peaks-layer");
const geodesicLayer = overlayLayer.append("g").attr("id", "geodesic-layer");
const containerLayer = mainG.append("g").attr("id", "container-layer");
const pinLayer = mainG.append("g").attr("id", "pin-layer");
const quizLayer = mainG.append("g").attr("id", "quiz-layer");
const viewNotice = document.getElementById("view-notice");
const texasDataLocal = coreMapData.texasData;
const worldDataLocal = coreMapData.worldData;
const statesDataLocal = coreMapData.statesData;
let txCountiesDataLocal = TexasCountyData.embedded(coreMapData.txCountiesData || readGlobalData("txCountiesData"));
let txCountiesRenderData = txCountiesDataLocal ? simplifyFeatureCollection(txCountiesDataLocal, lowPowerMode ? 6 : 3) : null;
let txCountiesLoadPromise = null;
let quizCitiesDataLocal = readGlobalData("citiesData");
const texasFeature = texasDataLocal?.features?.[0] || texasDataLocal;
if (!texasDataLocal || !worldDataLocal || !statesDataLocal) throw new Error("Map data missing.");

function simplifyRing(ring, stride) {
    if (!Array.isArray(ring) || ring.length < 4 || stride <= 1) return ring;
    const out = [];
    for (let i = 0; i < ring.length; i += stride) out.push(ring[i]);
    const last = ring[ring.length - 1];
    const first = out[0];
    if (!first || first[0] !== last[0] || first[1] !== last[1]) out.push(last);
    return out.length >= 4 ? out : ring;
}

function simplifyGeometry(geometry, stride) {
    if (!geometry || stride <= 1) return geometry;
    if (geometry.type === "Polygon") {
        return {
            ...geometry,
            coordinates: (geometry.coordinates || []).map(ring => simplifyRing(ring, stride))
        };
    }
    if (geometry.type === "MultiPolygon") {
        return {
            ...geometry,
            coordinates: (geometry.coordinates || []).map(poly => (poly || []).map(ring => simplifyRing(ring, stride)))
        };
    }
    return geometry;
}

function simplifyFeatureCollection(fc, stride) {
    if (!fc || fc.type !== "FeatureCollection" || !Array.isArray(fc.features) || stride <= 1) return fc;
    return {
        ...fc,
        features: fc.features.map(feature => ({
            ...feature,
            geometry: simplifyGeometry(feature.geometry, stride)
        }))
    };
}

const worldRenderData = lowPowerMode ? simplifyFeatureCollection(worldDataLocal, 2) : worldDataLocal;
const worldPreviewData = simplifyFeatureCollection(worldDataLocal, lowPowerMode ? 8 : 4);
const compareRenderData = lowPowerMode ? simplifyFeatureCollection(worldDataLocal, 4) : worldRenderData;
compareLandLayer.selectAll("path").data(compareRenderData.features).join("path").attr("class", "compare-country").attr("d", "");
const topoTextureSrc2d = lowPowerMode ? "data/topography_2048x1024.jpg" : "data/topography_5400.jpg";
const ZOOM_SCALE_MIN = 0.5;
const ZOOM_SCALE_MAX = 40;
const ZOOM_SCALE_STEP = 1.25;
const ZOOM_TRANSITION_MS = 180;
const SIDEBAR_COLLAPSE_KEY = "txproj.sidebarCollapsed.v1";
let currentContainerName = "Texas", currentContainerData = texasFeature, txX0, txY0, txX1, txY1, containerProjection, containerPath;
let warpPath = null, ghostPath = null, maxBoundaryDistance = 0, flatPath = null, flatProjection = null, lastFlatBaseProjection = "", currentSkinId = "classic", allowClickContainer = false, currentViewMode = "warped", last2DMode = "warped", hoverToken = 0, topoInitialized = false, lastHoverCoords = null, lastHoverHtml = null, lastClickCoords = null, isHoveringCountry = false, currentZoom = 1, lockedCountry = null, compareSplit = 0.5, heatmapEnabled = false, isCompareDragging = false, initialPresetApplied = false;
let countryKeyboard = null;
let lockedCity = null, lockedPin = false;
let statsDismissed = false;
let lastPinLocationState = null;
let zoomUiSyncTimer = null;
let zoomFrameRaf = null;
let pendingZoomTransform = null;
let isGestureZooming = false;
let needsGestureRestore = false;
let needsImageryRestore = false;
let renderedPreview = false;
let zoomGestureEndTimer = null;
let cachedHeatmapKey = "";
let cachedHeatmapSamples = null;
let cachedHeatmapMaxStretch = 8;
let publishedSnapshot = null;
let cachedCountyFeatures = null;
let cachedCountyPathKey = "";
let projectionJobs = null;
let overlayProjection = null;
const containerRequests = TexasMapRequest.create();
let notebookRestoreVersion = 0;
let placeSearchIntent = 0;
let projectionSearchFailed = false;
let lastFlatSize = "";
let preparedGrid = null;
let preparedRaster = null;
let gpuCountryPainter = null;
let gpuComposition = null;
let gpuCountryVersion = -1;
let cachedGridKey = "";
const countryPathCache = TexasPathCache.create();
const countryGeometry = TexasPathCache.createBinding();
const ghostGeometry = TexasPathCache.createBinding();
const compareGeometry = TexasPathCache.createBinding();
function getCompareSurfaceLabel() {
    return currentViewMode === "compare" ? "live" : "-";
}

function getInteractionState() {
    const states = [];
    if (isGestureZooming) states.push("zoom");
    if (isCompareDragging) states.push("compare-drag");
    return states.length ? states.join("+") : "idle";
}

function syncPerfDebugApp(extra = {}) {
    updatePerfDebugSection("app", {
        mode: currentViewMode,
        interaction: getInteractionState(),
        renderPath: extra.renderPath || perfDebugState.sections.app.renderPath || "vector",
        zoom: Number.isFinite(currentZoom) ? currentZoom.toFixed(2) : "1.00",
        preferredGridStep: extra.preferredGridStep ?? perfDebugState.sections.app.preferredGridStep ?? "-",
        fallbackGridStep: extra.fallbackGridStep ?? perfDebugState.sections.app.fallbackGridStep ?? "-",
        gpuFailureReason: extra.gpuFailureReason ?? perfDebugState.sections.app.gpuFailureReason ?? "-",
        lowPowerMode: lowPowerMode ? "on" : "off",
        gpu2d: useGpuRaster2d ? "on" : "off",
        compareSplit: currentViewMode === "compare" ? compareSplit.toFixed(2) : "-",
        compareSurface: extra.compareSurface ?? getCompareSurfaceLabel()
    });
}

svg.append("defs").append("clipPath").attr("id", "container-clip").append("path");
let appliedBoundaryCamera = {x:0,y:0,k:1};
const containerBoundary = TexasContainerBoundary.create({svg:svg.node(),world:worldGroup.node(),groups:[worldGroup.node(),rasterLayer.node(),ghostLayer.node(),...(new URLSearchParams(location.search).get("lineRenderer")==="gpu"?[overlayLayer.node()]:[])],clip:svg.select("#container-clip").node(),preferMask:lowPowerMode,getViewport:()=>({...appliedBoundaryCamera,width,height})});
let countryHover = null;
TexasLayers.init({ containsPointer:containerBoundary.containsPointer, mapContainer, worldGroup: landLayer, overlayGroups: { rivers: riversLayer, lakes: lakesLayer, roads: roadsLayer, cities: citiesLayer, peaks: peaksLayer }, worldData: worldRenderData, tooltip, hoverInfo });
TexasLayers.setLegendCallback(TexasUI.updateLegend); TexasViewModes.init({ mapContainer, noticeEl: viewNotice });
TexasRaster.init({ layer: rasterLayer, worldData: worldDataLocal, satelliteSrc: "data/blue_marble_2048.png", topoSrc: topoTextureSrc2d });
if (TexasRaster.setQuality) TexasRaster.setQuality(lowPowerMode ? { maxDimension: 960, gridStep: 12 } : { maxDimension: 1400, gridStep: 8 });
if (window.TexasGpuRaster && TexasGpuRaster.init) {
    TexasGpuRaster.init({
        host: warpPaneInner,
        satelliteSrc: "data/blue_marble_2048.png",
        topoSrc: topoTextureSrc2d,
        onImageReady: () => renderImagery(),
        enabled: useGpuRaster2d
    });
}
try {
    const saved = parseFloat(localStorage.getItem("txproj.compareSplit.v1") || "");
    if (Number.isFinite(saved) && saved > 0.1 && saved < 0.9) compareSplit = saved;
} catch {
    // Ignore storage errors.
}
setCompareSplit(compareSplit);

function syncMapViewportVars() {
    if (!mapContainer) return;
    mapContainer.style.setProperty("--map-width", `${Math.round(width)}px`);
    mapContainer.style.setProperty("--map-height", `${Math.round(height)}px`);
}

function syncComparePerformanceUi() {
    if (!mapContainer) return;
    const compareActive = currentViewMode === "compare";
    mapContainer.classList.toggle("perf-compare-lite", lowPowerMode && compareActive);
    mapContainer.classList.toggle("perf-compare-interaction", lowPowerMode && compareActive && (isGestureZooming || isCompareDragging));
}

syncMapViewportVars();
syncPerfDebugApp({ renderPath: currentViewMode === "topo3d" ? "topo3d" : "vector" });
if (window.TexasGeodesic) {
    TexasGeodesic.init({
        layer: geodesicLayer,
        toggleEl: document.getElementById("toggle-geodesic"),
        clearButton: document.getElementById("geo-clear"),
        readoutEl: document.getElementById("geo-readout")
    });
}
function setQuizCountryHighlights(target, clicked) {
    landLayer.selectAll(".country")
        .classed("quiz-target", d => !!target && d === target)
        .classed("quiz-clicked", d => !!clicked && d === clicked);
}

function isCompactViewport() {
    if (!window.matchMedia) return false;
    return window.matchMedia(TexasMapPanels.compactQuery).matches;
}

function isShapePickerOpen() {
    return !!(shapePickerPanel && !shapePickerPanel.classList.contains("hidden"));
}

function closeTopOverlay() {
    if (window.TexasLearningWorksheet?.isOpen?.()) {
        TexasLearningWorksheet.close();
        return true;
    }
    if (lockedCountry || lockedCity || lockedPin) {
        clearInspectLock(true);
        return true;
    }
    if (isShapePickerOpen() && window.TexasShapePicker?.close) {
        TexasShapePicker.close();
        return true;
    }
    if (sidebar && !sidebar.classList.contains("hidden")) {
        setSidebarHidden(true);
        return true;
    }
    return false;
}

function syncZoomControls(nextScale) {
    if (!nextScale) return;
    const terrainMode = currentViewMode === "topo3d";
    const terrain = terrainMode ? TexasTopo3D.getZoomState() : null;
    const scale = terrainMode ? terrain?.scale ?? 1 : Number.isFinite(nextScale) ? nextScale : currentZoom;
    if (zoomInButton) zoomInButton.disabled = terrainMode ? !terrain || scale >= terrain.max - 1e-9 : scale >= ZOOM_SCALE_MAX - 1e-9;
    if (zoomOutButton) zoomOutButton.disabled = terrainMode ? !terrain || scale <= terrain.min + 1e-9 : scale <= ZOOM_SCALE_MIN + 1e-9;
    if (zoomResetButton) {
        zoomResetButton.textContent = `${Math.round(scale * 100)}%`;
        zoomResetButton.disabled = terrainMode && !terrain;
    }
}

function setStatsHidden(hidden) {
    if (!statsPanel) return;
    statsPanel.classList.toggle("hidden", !!hidden);
    statsPanel.setAttribute("aria-hidden", String(!!hidden));
}

function revealStats() {
    if (!statsDismissed) return;
    statsDismissed = false;
    setStatsHidden(false);
}

function dismissStats() {
    statsDismissed = true;
    setStatsHidden(true);
}

if (typeof window !== "undefined") {
    window.TexasProjectionUI = window.TexasProjectionUI || {};
    window.TexasProjectionUI.revealStats = revealStats;
    window.TexasProjectionUI.dismissStats = dismissStats;
    window.TexasProjectionUI.isInspectLocked = () => !!(lockedCountry || lockedCity || lockedPin);
}

function clearZoomUiTimer() {
    if (!zoomUiSyncTimer) return;
    clearTimeout(zoomUiSyncTimer);
    zoomUiSyncTimer = null;
}

function syncZoomControlsDeferred(scale) {
    const safe = Number.isFinite(scale) ? scale : currentZoom;
    if (!zoomUiSyncTimer) {
        syncZoomControls(safe);
        zoomUiSyncTimer = setTimeout(() => {
            zoomUiSyncTimer = null;
        }, 90);
    }
}

function applyPendingZoomFrame() {
    zoomFrameRaf = null;
    if (!pendingZoomTransform) return;
    const transform = pendingZoomTransform;
    pendingZoomTransform = null;
    mainG.attr("transform", transform);
    TexasLayers.setViewport({x:transform.x,y:transform.y,k:transform.k,width,height});
    cursorReadout.refresh();
    appliedBoundaryCamera = {x:transform.x,y:transform.y,k:transform.k};
    containerBoundary.syncViewport();
    compareG.attr("transform", transform);
    if (window.TexasGpuRaster) TexasGpuRaster.setTransform(transform);
    updateGpuCountries(false);
    const k = transform.k;
    currentZoom = k;
    pinLayer.selectAll("circle.pin").attr("r", pinRadiusFor(k));
    pinLayer.selectAll("circle.pin-hit").attr("r", 12 / Math.max(0.6, k));
    if (!isGestureZooming) heatmapLayer.selectAll("circle.heat-dot").attr("r", heatmapRadiusFor(k));
    syncZoomControlsDeferred(k);
}

function queueZoomFrame(transform) {
    pendingZoomTransform = transform;
    if (zoomFrameRaf) return;
    zoomFrameRaf = requestAnimationFrame(applyPendingZoomFrame);
}

function setGestureZooming(active) {
    isGestureZooming = !!active;
    if (mapContainer) mapContainer.classList.toggle("is-zooming", isGestureZooming);
    if (lowPowerMode) landLayer.classed("perf-zooming", isGestureZooming);
    syncComparePerformanceUi();
    syncPerfDebugApp();
}

function setZoomTransform(transformOrScale, options = {}) {
    if (!svg || !transformOrScale) return;
    const transition = (options.immediate || lowPowerMode) ? svg : svg.transition().duration(ZOOM_TRANSITION_MS);
    if (typeof transformOrScale === "number") {
        const targetScale = Math.max(ZOOM_SCALE_MIN, Math.min(ZOOM_SCALE_MAX, transformOrScale));
        transition.call(zoom.scaleTo, targetScale, [width / 2, height / 2]);
        return;
    }
    transition.call(zoom.transform, transformOrScale);
}

function resetZoom() {
    ++notebookRestoreVersion;
    if (currentViewMode === "topo3d") { TexasTopo3D.resetView(); return; }
    setZoomTransform(d3.zoomIdentity, { immediate: false });
}

function zoomByFactor(step) {
    ++notebookRestoreVersion;
    if (currentViewMode === "topo3d") { TexasTopo3D.zoomByFactor(step); return; }
    const transform = d3.zoomTransform(svg.node());
    const nextScale = Math.max(ZOOM_SCALE_MIN, Math.min(ZOOM_SCALE_MAX, transform.k * step));
    setZoomTransform(nextScale);
}

function syncMapZoomControls() {
    if (!svg) return;
    syncZoomControls(d3.zoomTransform(svg.node()).k);
}

function setSidebarHidden(hidden) {
    if (!sidebar) return;
    sidebar.classList.toggle("hidden", !!hidden);
    const isHidden = sidebar.classList.contains("hidden");
    if (sidebarToggleButton) {
        sidebarToggleButton.setAttribute("aria-expanded", String(!isHidden));
        sidebarToggleButton.setAttribute("aria-label", "Toggle menu");
        sidebarToggleButton.setAttribute("aria-controls", "sidebar");
        if (isCompactViewport()) sidebarToggleButton.textContent = isHidden ? "☰" : "✕";
        else sidebarToggleButton.textContent = "☰";
    }
    if (sidebarBackdrop) {
        const showBackdrop = isCompactViewport() && !isHidden;
        sidebarBackdrop.classList.toggle("visible", showBackdrop);
        sidebarBackdrop.setAttribute("aria-hidden", String(!showBackdrop));
    }
    sidebar.setAttribute("aria-hidden", String(!!hidden));
}

function syncSidebarForViewport() {
    if (!sidebar) return;
    if (isCompactViewport()) setSidebarHidden(true);
    else setSidebarHidden(false);
}

function readCollapsedSections() {
    try {
        const raw = localStorage.getItem(SIDEBAR_COLLAPSE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return {
            hasStoredValue: raw !== null,
            values: Array.isArray(parsed) ? new Set(parsed) : new Set()
        };
    } catch {
        return {
            hasStoredValue: false,
            values: new Set()
        };
    }
}

function writeCollapsedSections(values) {
    try {
        localStorage.setItem(SIDEBAR_COLLAPSE_KEY, JSON.stringify(Array.from(values)));
    } catch {
        // Ignore storage errors.
    }
}

function initControlSectionToggles() {
    if (!sidebar) return;
    const stored = readCollapsedSections();
    const collapsed = stored.values;
    const sections = Array.from(sidebar.querySelectorAll(".control-section"));
    sections.forEach((section, index) => {
        const heading = section.querySelector("h3");
        if (!heading) return;
        const key = heading.textContent ? heading.textContent.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-") : `section-${index}`;
        section.dataset.sectionKey = key;
        const defaultCollapsedMobile = section.dataset.defaultCollapsedMobile === "true";
        const isCollapsed = collapsed.has(key) || (!stored.hasStoredValue && defaultCollapsedMobile && isCompactViewport());
        section.classList.toggle("collapsed", isCollapsed);
        heading.setAttribute("role", "button");
        heading.setAttribute("tabindex", "0");
        heading.setAttribute("aria-expanded", String(!isCollapsed));
        const toggle = () => {
            const nextCollapsed = !section.classList.contains("collapsed");
            section.classList.toggle("collapsed", nextCollapsed);
            heading.setAttribute("aria-expanded", String(!nextCollapsed));
            if (nextCollapsed) collapsed.add(key);
            else collapsed.delete(key);
            writeCollapsedSections(collapsed);
        };
        heading.addEventListener("click", toggle);
        heading.addEventListener("keydown", (event) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            toggle();
        });
    });
}

function resolveQuizCitiesData() {
    if (quizCitiesDataLocal) return quizCitiesDataLocal;
    if (typeof citiesData !== "undefined" && citiesData) {
        quizCitiesDataLocal = citiesData;
        return citiesData;
    }
    return null;
}

function clearQuizOverlays() {
    setQuizCountryHighlights(null, null);
    quizLayer.selectAll("*").remove();
}

function getActiveLearningLesson() {
    if (!window.TexasLearningUI || typeof TexasLearningUI.getActiveLesson !== "function") return null;
    return TexasLearningUI.getActiveLesson();
}

function findTxCountyAtLonLat(lonLat) {
    if (!lonLat || !txCountiesDataLocal || !Array.isArray(txCountiesDataLocal.features)) return null;
    for (const feature of txCountiesDataLocal.features) {
        try {
            if (d3.geoContains(feature, lonLat)) return feature;
        } catch {
            // Ignore invalid county geometries.
        }
    }
    return null;
}

function supportsTexasCountyContext() {
    return !!containerProjection && currentContainerName === "Texas" && isWarpLikeMode(currentViewMode);
}

function getTexasCountyLabelForWorldCoords(coords) {
    if (!coords || !supportsTexasCountyContext()) return "";
    const landing = TexasWarp.warpPoint(coords[0], coords[1]);
    if (!landing || !Number.isFinite(landing[0]) || !Number.isFinite(landing[1])) return "";
    const texasLonLat = containerProjection.invert(landing);
    const county = findTxCountyAtLonLat(texasLonLat);
    if (!county || !county.properties) return "";
    return county.properties.COUNTY || county.properties.name || "";
}

function getCurrentPinLocationState(coords) {
    if (!coords || !Array.isArray(coords) || coords.length < 2) return null;
    const pinState = (window.TexasPin && typeof TexasPin.getLastState === "function") ? TexasPin.getLastState() : null;
    const candidates = [lastPinLocationState, pinState];
    return candidates.find((candidate) => (
        candidate
        && Number.isFinite(candidate.lat)
        && Number.isFinite(candidate.lon)
        && candidate.lat === coords[1]
        && candidate.lon === coords[0]
    )) || null;
}

function buildNotebookPinnedContext() {
    if (!lastClickCoords || !Array.isArray(lastClickCoords) || lastClickCoords.length < 2) return null;
    const lesson = getActiveLearningLesson();
    const location = getCurrentPinLocationState(lastClickCoords);
    const lat = lastClickCoords[1];
    const lon = lastClickCoords[0];
    const placeLabel = TexasPlaceLabels.fromPin(location, lat, lon);
    return {
        timestamp: new Date().toISOString(),
        placeLabel,
        lat,
        lon,
        containerName: currentContainerName,
        texasCounty: getTexasCountyLabelForWorldCoords(lastClickCoords),
        texasCountyContextSupported: supportsTexasCountyContext(),
        lessonId: lesson ? lesson.id : null
    };
}

function syncLearningPinnedContext() {
    if (!window.TexasLearningUI || typeof TexasLearningUI.setPinnedContext !== "function") return;
    TexasLearningUI.setPinnedContext(buildNotebookPinnedContext());
}

function syncLearningQuizProgress() {
    if (!window.TexasLearningUI || typeof TexasLearningUI.setBestQuizStreak !== "function") return;
    if (!window.TexasQuiz || typeof TexasQuiz.getView !== "function") return;
    const view = TexasQuiz.getView();
    if (!view) return;
    const best = Math.max(Number(view.bestStreak) || 0, Number(view.allTimeBestStreak) || 0);
    TexasLearningUI.setBestQuizStreak(best);
}

function syncQuizLearner(profile) {
    ++notebookRestoreVersion;
    if (window.TexasQuiz && typeof TexasQuiz.setLearnerBestStreak === "function") {
        TexasQuiz.setLearnerBestStreak(Number(profile?.bestQuizStreak) || 0);
    }
    pinLayer.selectAll("circle").remove();
    lastClickCoords = null;
    lastPinLocationState = null;
    if (window.TexasPin) TexasPin.update(null, coordsInfo, pinInfo);
    syncLearningPinnedContext();
    cursorReadout.clear();
}

function startNotebookQuiz(entries) {
    if (!window.TexasQuiz || typeof TexasQuiz.startNotebookQuiz !== "function") return;
    TexasQuiz.startNotebookQuiz(entries);
}

function setTxCountiesEnabled(enabled) {
    const toggle = document.getElementById("toggle-tx-counties");
    if (!toggle) return;
    toggle.checked = !!enabled;
    renderTxCounties();
}
function quizSyncContext() {
    if (!window.TexasQuiz) return;
    const lesson = getActiveLearningLesson();
    const lessonQuizMode = lesson?.preset?.quizMode || "";
    TexasQuiz.setContext({
        viewMode: currentViewMode,
        containerName: currentContainerName,
        containerProjection,
        isWarpLike: isWarpLikeMode(currentViewMode),
        zoomScale: currentZoom,
        hudPromptOverride: lesson && lessonQuizMode && lessonQuizMode !== "off" ? lesson.hudPrompt || "" : "",
        hudHintOverride: lesson && lessonQuizMode && lessonQuizMode !== "off" ? lesson.hudHint || "" : ""
    });
}
if (window.TexasQuiz) {
    let cityLoad=null,lastQuizMode='off';
    /** @type {Promise<void>|null} */
    let countyPracticeLoad = null;
    function loadPracticeCounties() {
        if (countyPracticeLoad) return;
        TexasQuiz.setTxCountiesData(null);
        countyPracticeLoad = ensureTxCountiesDataLoaded()
            .then(data => { TexasQuiz.setTxCountiesData(data); })
            .catch(error => TexasQuiz.setTxCountiesData(null, error instanceof Error ? error.message : String(error)))
            .finally(() => { countyPracticeLoad = null; });
    }
    function loadPracticeCities(){
        if(cityLoad||quizCitiesDataLocal)return;
        TexasQuiz.setCitiesData(null);
        cityLoad=TexasCityData.load().then(data=>{quizCitiesDataLocal=data;TexasQuiz.setCitiesData(data);})
            .catch(error=>TexasQuiz.setCitiesData(null,error instanceof Error?error.message:String(error)))
            .finally(()=>{cityLoad=null;});
    }
    window.addEventListener('txproj:quiz-state',event=>{
        if(event.detail.mode===lastQuizMode)return;lastQuizMode=event.detail.mode;
        if(event.detail.needsCityData)loadPracticeCities();
        if(event.detail.needsCountyData)loadPracticeCounties();
    });
    window.addEventListener('txproj:city-data-retry',loadPracticeCities);
    window.addEventListener('txproj:county-data-retry',loadPracticeCounties);
    TexasQuiz.init({
        worldData: worldDataLocal,
        citiesData: resolveQuizCitiesData(),
        usStatesData: statesDataLocal,
        txCountiesData: txCountiesDataLocal,
        quizLayer,
        setCountryHighlights: setQuizCountryHighlights,
        clearOverlays: clearQuizOverlays,
        setTxCountiesEnabled
    });
}
function ensureTopo3D() {
    if (topoInitialized || !window.TexasTopo3D || !topoDiv) return;
    const exaggeration = parseFloat(document.getElementById("topo-exaggeration")?.value || "1");
    TexasTopo3D.init({ container: topoDiv, heightmapSrc: "data/gebco_bathy_2048x1024_8bit.jpg", colorSrc: "data/blue_marble_2048.png", exaggeration: Number.isFinite(exaggeration) ? exaggeration : 1 });
    topoInitialized = true;
}
function isWarpLikeMode(mode) {
    return mode === "warped" || mode === "compare" || mode === "satellite" || mode === "topo2d";
}

async function ensureTxCountiesDataLoaded() {
    if (txCountiesDataLocal && txCountiesDataLocal.features) return txCountiesDataLocal;
    const embedded = TexasCountyData.embedded(readGlobalData("txCountiesData"));
    if (embedded) {
        txCountiesDataLocal = embedded;
        txCountiesRenderData = simplifyFeatureCollection(embedded, lowPowerMode ? 6 : 3);
        return txCountiesDataLocal;
    }
    if (!txCountiesLoadPromise) {
        if (window.TexasViewModes && TexasViewModes.setLoading) TexasViewModes.setLoading("txCountiesData", true, "Loading Texas counties");
        txCountiesLoadPromise = loadJsonCached("txCountiesDataPromise", "tx_counties.json")
            .then((value) => {
                const data = TexasCountyData.read(value);
                txCountiesDataLocal = data;
                txCountiesRenderData = simplifyFeatureCollection(data, lowPowerMode ? 6 : 3);
                window.txCountiesData = data;
                return data;
            })
            .catch(async () => {
                delete dataCache.txCountiesDataPromise;
                await loadScriptOnce("data.js");
                const fallback = readGlobalData("txCountiesData");
                if (fallback && fallback.features) {
                    txCountiesDataLocal = TexasCountyData.read(fallback);
                    txCountiesRenderData = simplifyFeatureCollection(fallback, lowPowerMode ? 6 : 3);
                    return fallback;
                }
                throw new Error("Unable to load Texas counties data");
            })
            .finally(() => {
                txCountiesLoadPromise = null;
                if (window.TexasViewModes && TexasViewModes.setLoading) TexasViewModes.setLoading("txCountiesData", false);
            });
    }
    return txCountiesLoadPromise;
}

function setCheckboxValue(id, checked) {
    const el = document.getElementById(id);
    if (!el) return;
    el.checked = !!checked;
}

function setSelectValue(id, value) {
    const el = document.getElementById(id);
    if (!el || value == null) return;
    el.value = value;
}

function setRangeValue(id, value) {
    const el = document.getElementById(id);
    if (!el || value == null) return;
    el.value = String(value);
}

const DEFAULT_LEARNING_SETUP_PRESET = {
    containerName: "Texas",
    viewMode: "warped",
    baseProjection: "mercator",
    warpStrength: 1,
    radialExponent: 1,
    warpMode: "radial",
    meshSegments: 96,
    poleLat: 90,
    poleLon: 0,
    poleSpin: 0,
    showGhost: false,
    showGrid: true,
    heatmap: false,
    choropleth: "none",
    quizMode: "off",
    toggles: {}
};

function applyLearningPreset(lesson) {
    const preset = lesson?.preset || DEFAULT_LEARNING_SETUP_PRESET;
    const toggles = preset.toggles || {};

    setSelectValue("container-select", preset.containerName || "Texas");

    setSelectValue("view-mode", preset.viewMode || "warped");

    setSelectValue("projection-select", preset.baseProjection || "mercator");
    setRangeValue("warp-strength", preset.warpStrength);
    setRangeValue("radial-exponent", preset.radialExponent);
    setSelectValue("warp-mode", preset.warpMode || "radial");
    setRangeValue("mesh-segments", preset.meshSegments);
    setRangeValue("pole-lat", preset.poleLat);
    setRangeValue("pole-lon", preset.poleLon);
    setRangeValue("pole-spin", preset.poleSpin);

    setCheckboxValue("toggle-ghost", !!preset.showGhost);
    setCheckboxValue("toggle-grid", !!preset.showGrid);
    setCheckboxValue("toggle-heatmap", !!preset.heatmap);
    heatmapEnabled = !!preset.heatmap;
    setCheckboxValue("toggle-container", true);
    setCheckboxValue("toggle-clip", true);
    setCheckboxValue("toggle-click-container", false);
    allowClickContainer = false;

    setCheckboxValue("toggle-weather", !!toggles.weather);
    if (window.TexasWeather) TexasWeather.setEnabled(!!toggles.weather);
    TexasViewModes.setWeatherEnabled(!!toggles.weather);
    setSelectValue("weather-provider", "auto");
    if (window.TexasWeather) TexasWeather.setProvider("auto");
    TexasViewModes.setWeatherProvider("auto");

    setCheckboxValue("toggle-rivers", !!toggles.rivers);
    setCheckboxValue("toggle-lakes", !!toggles.lakes);
    setCheckboxValue("toggle-roads", !!toggles.roads);
    setCheckboxValue("toggle-cities", !!toggles.cities);
    setCheckboxValue("toggle-peaks", !!toggles.peaks);
    setCheckboxValue("toggle-tx-counties", !!toggles.txCounties);
    TexasLayers.setFeatureToggles({
        rivers: !!toggles.rivers,
        lakes: !!toggles.lakes,
        roads: !!toggles.roads,
        cities: !!toggles.cities,
        peaks: !!toggles.peaks
    }, { render: false });

    const choroplethId = preset.choropleth || "none";
    setSelectValue("choropleth-select", choroplethId);
    TexasLayers.setChoropleth(choroplethId);
    TexasUI.updateLegend(TexasLayers.getChoroplethInfo());

    const quizModeEl = document.getElementById("quiz-mode");
    if (quizModeEl) {
        quizModeEl.value = preset.quizMode || "off";
        quizModeEl.dispatchEvent(new Event("change"));
    }

    return updateContainer(preset.containerName || "Texas");
}

async function restoreLearningNotebookEntry(entry, lesson) {
    const restoreVersion=++notebookRestoreVersion;
    const profileId=document.getElementById("learner-profile-select")?.value;
    if (!entry || typeof entry !== "object") return;
    if (lesson) {
        if (!await applyLearningPreset(lesson)) return;
    } else if (typeof entry.containerName === "string" && entry.containerName) {
        const containerSelect = document.getElementById("container-select");
        const hasContainer = Array.from(containerSelect?.options || [])
            .some((option) => option.value === entry.containerName);
        if (hasContainer && !await updateContainer(entry.containerName)) return;
    }

    if (restoreVersion!==notebookRestoreVersion || profileId!==document.getElementById("learner-profile-select")?.value) return;
    const lat = Number(entry.lat);
    const lon = Number(entry.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) return;
    const coords = [lon, lat];
    const target = getPinPoint(coords);

    lastPinLocationState = {
        lat,
        lon,
        location: null,
        placeLabel: TexasPlaceLabels.display(entry),
        savedPlaceLabel: TexasPlaceLabels.display(entry),
        postalLabel: ""
    };
    updatePin(coords);
    if (!target) return;
    const transform = d3.zoomTransform(svg.node());
    setZoomTransform(
        d3.zoomIdentity.translate(width / 2, height / 2).scale(transform.k).translate(-target[0], -target[1]),
        { immediate: true }
    );
}

function initLearningUi() {
    if (!window.TexasLearningUI || !window.TexasLearningContent) return;
    const lessons = TexasLearningContent.getLessons();
    TexasLearningUI.init({
        lessons,
        progressEl: document.getElementById("learning-progress"),
        currentEl: document.getElementById("learning-current"),
        cardsEl: document.getElementById("learning-cards"),
        returnButtonEl: document.getElementById("learning-return-btn"),
        exitButtonEl: document.getElementById("learning-exit-btn"),
        profileSelectEl: document.getElementById("learner-profile-select"),
        profileCreateToggleEl: document.getElementById("learner-profile-create-toggle"),
        profileRenameToggleEl: document.getElementById("learner-profile-rename-toggle"),
        profileDeleteToggleEl: document.getElementById("learner-profile-delete-toggle"),
        profileFormEl: document.getElementById("learner-profile-form"),
        profileFormLabelEl: document.getElementById("learner-profile-form-label"),
        profileNameEl: document.getElementById("learner-profile-name"),
        profileSubmitEl: document.getElementById("learner-profile-submit"),
        profileFormCancelEl: document.getElementById("learner-profile-form-cancel"),
        profileDeleteConfirmEl: document.getElementById("learner-profile-delete-confirm"),
        profileDeleteMessageEl: document.getElementById("learner-profile-delete-message"),
        profileDeleteSubmitEl: document.getElementById("learner-profile-delete-submit"),
        profileDeleteCancelEl: document.getElementById("learner-profile-delete-cancel"),
        profileStatusEl: document.getElementById("learner-profile-status"),
        backupExportEl: document.getElementById("learner-backup-export"),
        backupImportEl: document.getElementById("learner-backup-import"),
        backupFileEl: document.getElementById("learner-backup-file"),
        backupPreviewEl: document.getElementById("learner-backup-preview"),
        backupPreviewTextEl: document.getElementById("learner-backup-preview-text"),
        backupConfirmEl: document.getElementById("learner-backup-confirm"),
        backupCancelEl: document.getElementById("learner-backup-cancel"),
        backupStatusEl: document.getElementById("learner-backup-status"),
        storageStatusEl: document.getElementById("learning-storage-status"),
        notebookCurrentEl: document.getElementById("notebook-current"),
        notebookCountyStatusEl: document.getElementById("notebook-county-status"),
        notebookInputEl: document.getElementById("notebook-note-input"),
        notebookSaveEl: document.getElementById("notebook-save-btn"),
        notebookListEl: document.getElementById("notebook-list"),
        notebookQuizStartEl: document.getElementById("notebook-quiz-start"),
        worksheetOpenEl: document.getElementById("notebook-worksheet-open"),
        onNotebookChange: (entries) => {
            if (window.TexasQuiz && typeof TexasQuiz.setNotebookPins === "function") {
                TexasQuiz.setNotebookPins(entries);
            }
        },
        onStartNotebookQuiz: startNotebookQuiz,
        onApplyPreset: applyLearningPreset,
        onRestoreNotebookEntry: restoreLearningNotebookEntry,
        onLessonChange: (lesson, noticeHtml) => {
            if (window.TexasViewModes && TexasViewModes.setLessonNotice) {
                TexasViewModes.setLessonNotice(noticeHtml || "", {
                    ...lesson?.preset,
                    containerBorder: true, clip: true, clickContainer: false, weatherProvider: "auto"
                });
            }
            quizSyncContext();
            syncLearningPinnedContext();
        },
        onLearnerChange: (learner) => {
            if (window.TexasLearningWorksheet?.close) TexasLearningWorksheet.close();
            syncQuizLearner(learner);
        }
    });
    if (window.TexasLearningWorksheet && TexasLearningUI.getWorksheetSnapshot) {
        TexasLearningWorksheet.init({
            openButton: document.getElementById("notebook-worksheet-open"),
            getSnapshot: TexasLearningUI.getWorksheetSnapshot,
            lessons,
            canPrint: !isAndroidCapacitor,
            onPrint: () => window.print(),
            shareAdapter: isAndroidCapacitor ? window.TexasLearningWorksheetShare : null
        });
    }
    const activeLesson = TexasLearningUI.getActiveLesson ? TexasLearningUI.getActiveLesson() : null;
    if (activeLesson) {
        applyLearningPreset(activeLesson);
        initialPresetApplied = true;
    }
    syncLearningPinnedContext();
    syncLearningQuizProgress();
}

function shouldShowTxCounties() {
    const toggle = document.getElementById("toggle-tx-counties");
    if (!toggle || !toggle.checked) return false;
    return currentContainerName === "Texas" && isWarpLikeMode(currentViewMode) && !!containerProjection;
}
function renderTxCounties() {
    if (!countiesLayer) return;
    if (renderedPreview || !shouldShowTxCounties()) {
        countiesLayer.style("display", "none");
        return;
    }
    if (!txCountiesDataLocal || !txCountiesDataLocal.features) {
        countiesLayer.style("display", "none");
        ensureTxCountiesDataLoaded().then((data) => {
            if (window.TexasQuiz && typeof TexasQuiz.setTxCountiesData === "function" && data) {
                TexasQuiz.setTxCountiesData(data);
            }
            renderTxCounties();
        }).catch(() => {
            countiesLayer.style("display", "none");
        });
        return;
    }
    const countyRenderFeatures = (txCountiesRenderData || txCountiesDataLocal).features;
    countiesLayer.style("display", "block");
    if (cachedCountyPathKey === containerProjection && cachedCountyFeatures === countyRenderFeatures && !countiesLayer.selectAll("path").empty()) return;
    cachedCountyPathKey = containerProjection;
    cachedCountyFeatures = countyRenderFeatures;
    const countyPath = d3.geoPath().projection(containerProjection);
    countiesLayer.selectAll("path").data(countyRenderFeatures).join("path").attr("class", "tx-county").attr("d", countyPath);
}

function getHeatmapCacheKey() {
    return [
        currentContainerName,
        width,
        height,
        TexasWarp.getGeometryVersion()
    ].join("|");
}

function getRenderStateCacheKey() {
    return [
        currentViewMode,
        currentContainerName,
        width,
        height,
        TexasWarp.getGeometryVersion(),
        getInteractionState()
    ].join("|");
}

/** @param {WarpHeatmap} data */
function publishHeatmap(data) {
    cachedHeatmapKey=getHeatmapCacheKey();
    cachedHeatmapSamples=[];
    for(let i=0;i<data.values.length;i+=3)cachedHeatmapSamples.push({x:data.values[i],y:data.values[i+1],stretch:data.values[i+2]});
    cachedHeatmapMaxStretch=data.maxStretch;
}

function renderHeatmap() {
    if (!heatmapLayer) return;
    const shouldShow = !renderedPreview && heatmapEnabled && isWarpLikeMode(currentViewMode) && currentViewMode !== "topo3d" && typeof TexasWarp !== "undefined";
    if (!shouldShow) {
        heatmapLayer.style("display", "none");
        heatmapLayer.selectAll("circle").remove();
        return;
    }

    heatmapLayer.style("display", "block");
    const heatmapKey = getHeatmapCacheKey();
    if (cachedHeatmapKey !== heatmapKey || !Array.isArray(cachedHeatmapSamples)) {
        heatmapLayer.selectAll("circle").remove();
        const queue=projectionJobs?.getState();
        if (publishedSnapshot && queue && !queue.closed && !queue.running && !queue.pending) {
            projectionJobs.submit({analysisOnly:true,snapshot:publishedSnapshot,geometryVersion:TexasWarp.getGeometryVersion(),requestedAt:performance.now()});
        }
        return;
    }

    const samples = cachedHeatmapSamples || [];
    if (!samples.length) {
        heatmapLayer.selectAll("circle").remove();
        return;
    }

    const scale = d3.scaleSequential(d3.interpolateTurbo).domain([0, Math.log(cachedHeatmapMaxStretch)]);
    const r = heatmapRadiusFor(currentZoom);

    heatmapLayer.selectAll("circle").data(samples).join("circle")
        .attr("class", "heat-dot")
        .attr("r", r)
        .attr("cx", d => d.x)
        .attr("cy", d => d.y)
        .attr("fill", d => scale(Math.log(Math.max(1, d.stretch))));
}
function applyClip() {
    const enabled=isWarpLikeMode(currentViewMode) && (lowPowerMode || !!document.getElementById("toggle-clip")?.checked);
    if(containerBoundary.getState().enabled!==enabled){countryHover?.clear();TexasLayers.clearHover();}
    containerBoundary.apply(enabled);
}
/** Change boundary composition only; imagery recovery stays owned by the app. */
function updateClipping() {
    const enabled = isWarpLikeMode(currentViewMode) && (lowPowerMode || !!document.getElementById("toggle-clip")?.checked);
    if (containerBoundary.getState().enabled === enabled) return;
    applyClip();
    updateGpuCountries(false);
    if (!TexasGpuRaster.updateClip(containerBoundary.getCssClip(), enabled)) renderImagery();
}
function buildFlatPath(baseProjection) {
    const padding = 30;
    let projection = d3.geoEquirectangular();
    let fitTarget = worldDataLocal;
    if (baseProjection === "mercator") projection = d3.geoMercator();
    else if (baseProjection === "equal-area") projection = d3.geoEqualEarth();
    else if (baseProjection === "azimuthal") {
        projection = d3.geoAzimuthalEqualArea();
        fitTarget = { type: "Sphere" };
    }
    else if (baseProjection === "orthographic") {
        projection = d3.geoOrthographic();
        fitTarget = { type: "Sphere" };
    }
    flatProjection = projection.fitExtent([[padding, padding], [width - padding, height - padding]], fitTarget);
    flatPath = d3.geoPath().projection(flatProjection);
    lastFlatBaseProjection = baseProjection;
    lastFlatSize = `${width}|${height}`;
}

function setCompareSplit(t) {
    const next = Math.max(0.12, Math.min(0.88, t));
    compareSplit = next;
    if (mapContainer) mapContainer.style.setProperty("--compare-split", `${Math.round(compareSplit * 100)}%`);
    compareHandle?.setAttribute("aria-valuenow", String(Math.round(compareSplit * 100)));
}

function syncCompareModeUi() {
    if (!compareHandle) return;
    const enabled = currentViewMode === "compare";
    compareHandle.classList.toggle("hidden", !enabled);
    syncComparePerformanceUi();
}
const viewportResize = TexasViewportResize.create({
    measure:()=>({width:mapContainer.clientWidth,height:mapContainer.clientHeight}),
    current:()=>({width,height}),
    capture:()=>{
        const transform=d3.zoomTransform(svg.node());
        const mode=currentViewMode,baseMode=mode==="topo3d"?last2DMode:mode;
        const center=[(width/2-transform.x)/transform.k,(height/2-transform.y)/transform.k];
        const coords=isWarpLikeMode(baseMode)?TexasWarp.warpInvertApprox(...center):flatProjection?.invert(center);
        return {transform,mode,baseMode,coords,feature:containerRequests.current()?.value.feature,
            intent:notebookRestoreVersion,options:JSON.stringify(TexasUI.readDistortionOptions())};
    },
    owns:anchor=>!isGestureZooming&&d3.zoomTransform(svg.node())===anchor.transform&&currentViewMode===anchor.mode&&
        notebookRestoreVersion===anchor.intent&&containerRequests.current()?.value.feature===anchor.feature&&
        JSON.stringify(TexasUI.readDistortionOptions())===anchor.options,
    resize:async size=>{
        width=size.width;height=size.height;syncMapViewportVars();
        cachedHeatmapKey="";cachedCountyPathKey="";
        const requested=containerRequests.current()?.value;
        return updateContainer(requested?.name||currentContainerName,requested?.feature||currentContainerData,true);
    },
    restore:(anchor,size)=>{
        const target=anchor.coords?(isWarpLikeMode(anchor.baseMode)?TexasWarp.warpPoint(...anchor.coords):flatProjection?.(anchor.coords)):null;
        const transform=target&&target.every(Number.isFinite)?
            d3.zoomIdentity.translate(size.width/2-target[0]*anchor.transform.k,size.height/2-target[1]*anchor.transform.k).scale(anchor.transform.k):anchor.transform;
        svg.call(zoom.transform,transform);
    },
    onError:error=>console.error("Map viewport could not be resized",error)
});
/** @param {boolean} [preview] */
function renderGrid(preview = renderedPreview) {
    const show = !preview && currentViewMode !== "topo3d" && !!document.getElementById("toggle-grid")?.checked;
    gridLayer.style("display", show ? "block" : "none");
    if (!show) { gridLayer.selectAll("path").remove(); return; }
    const warped = isWarpLikeMode(currentViewMode);
    const step = lowPowerMode ? 36 : 20;
    const version = TexasWarp.getGeometryVersion();
    const key = `${version}|${warped}|${lastFlatBaseProjection}|${step}`;
    if (cachedGridKey === key && !gridLayer.selectAll("path").empty()) return;
    /** @type {(string|null)[]} */
    let paths = [];
    if (warped) {
        if (preparedGrid?.version !== version || preparedGrid.step !== step) {
            gridLayer.selectAll("path").remove();
            const queue = projectionJobs?.getState();
            if (publishedSnapshot && queue && !queue.closed && !queue.running && !queue.pending) {
                projectionJobs.submit({analysisOnly:true,snapshot:publishedSnapshot,geometryVersion:version,heatmap:false,gridStep:step,requestedAt:performance.now()});
            }
            return;
        }
        paths = preparedGrid.paths;
    } else {
        if (!flatPath) return;
        for(let x=-180;x<180;x+=step)for(let y=-80;y<=80;y+=step)paths.push(flatPath(d3.geoCircle().center([x,y]).radius(2)()));
    }
    gridLayer.selectAll("path").data(paths).join("path").attr("class","tissot").attr("d",path=>path);
    cachedGridKey = key;
}

/** Update only the original-map outline; preserve the last published preview state.
 * @param {boolean} [preview] */
function renderGhost(preview = renderedPreview) {
    const show = !!ghostPath && isWarpLikeMode(currentViewMode) && !preview && !!document.getElementById("toggle-ghost")?.checked;
    if (show) ghostGeometry.render(countryPathCache.get(ghostPath), worldDataLocal.features, outline => ghostLayer.selectAll(".ghost-country").attr("d", outline));
    ghostLayer.style("display", show ? "block" : "none");
}

/** Reconcile imagery and fallback ownership without changing vector or preview layers. */
function renderImagery() {
    const isWarpedMode = isWarpLikeMode(currentViewMode);
    const path = isWarpedMode ? warpPath : flatPath;
    if (!path || currentViewMode === "topo3d") return;
    const project = isWarpedMode ? TexasWarp.warpPoint : (flatProjection ? ((lon, lat) => flatProjection([lon, lat])) : null);
    const clipEnabled = isWarpedMode && (lowPowerMode || !!document.getElementById("toggle-clip")?.checked);
    const interactionHeavy = isGestureZooming || isCompareDragging;
    const interactionRasterMode = lowPowerMode && interactionHeavy ? "ultra" : "normal";
    const preferredGridStep = interactionHeavy ? (lowPowerMode ? 24 : 10) : (lowPowerMode ? 12 : 8);
    const fallbackGridStep = interactionHeavy ? (lowPowerMode ? 36 : 24) : (lowPowerMode ? 28 : 20);
    const renderCacheKey = getRenderStateCacheKey();
    const rasterMode = currentViewMode === "satellite" || currentViewMode === "topo2d";
    needsImageryRestore = rasterMode && isGestureZooming;
    let gpuHandled = false;
    let gpuFailureReason = "";
    if (window.TexasGpuRaster && TexasGpuRaster.update) {
        gpuHandled = !!TexasGpuRaster.update({
            mode: currentViewMode,
            project,
            width,
            height,
            gridStep: preferredGridStep,
            preparedMesh: preparedRaster?.version === TexasWarp.getGeometryVersion() && preparedRaster.width === width && preparedRaster.height === height && preparedRaster.step === preferredGridStep ? preparedRaster.vertices : null,
            cacheKey: renderCacheKey,
            clipEnabled,
            clipPath: containerBoundary.getCssClip()
        });
        if (!gpuHandled && TexasGpuRaster.getStatus) {
            const gpuStatus = TexasGpuRaster.getStatus();
            gpuFailureReason = gpuStatus && gpuStatus.failureReason ? gpuStatus.failureReason : "";
        }
    }
    const gpuFallbackActive = rasterMode && useGpuRaster2d && !gpuHandled && !!gpuFailureReason;
    if (window.TexasViewModes && TexasViewModes.setGpuFallback) {
        TexasViewModes.setGpuFallback(gpuFallbackActive, gpuFailureReason);
    }
    const renderPath = gpuHandled
        ? "gpu"
        : (rasterMode ? (gpuFailureReason ? "cpu-fallback" : "cpu") : "vector");
    if (gpuHandled) TexasRaster.update(null, "none");
    else TexasRaster.update(path, currentViewMode, {
        project,
        gridStep: gpuFallbackActive ? fallbackGridStep : preferredGridStep,
        maxDimension: gpuFallbackActive ? (lowPowerMode ? 640 : 900) : undefined,
        cacheKey: renderCacheKey,
        interactionMode: interactionRasterMode
    });
    syncPerfDebugApp({
        renderPath,
        preferredGridStep,
        fallbackGridStep,
        gpuFailureReason: gpuFailureReason || "-"
    });
}

function renderCurrentView(renderOptions = {}) {
    cursorReadout.refresh();
    if (currentViewMode !== "warped" && gpuCountryPainter) gpuCountryPainter.setVisible(false);
    const preview = !!renderOptions.preview;
    renderedPreview = preview;
    needsGestureRestore = !preview && isGestureZooming;
    const transform = d3.zoomTransform(svg.node());
    TexasLayers.setViewport({ x: transform.x, y: transform.y, k: transform.k, width, height });
    const useSvg = currentViewMode !== "topo3d";
    syncCompareModeUi();
    syncMapViewportVars();
    if (mapDiv) mapDiv.style.display = useSvg ? "block" : "none";
    if (!useSvg) ensureTopo3D();
    if (window.TexasTopo3D && topoDiv) TexasTopo3D.setVisible(!useSvg);
    syncMapZoomControls();
    if (!useSvg) {
        if(overlayProjection?.configure("hidden",null,null))TexasLayers.invalidateGeometry();
        if (gpuCountryPainter) gpuCountryPainter.setVisible(false);
        distortionMetrics.html("<strong>3D Topography</strong><br>Drag to rotate. Pinch, scroll, or use +/− to zoom.");
        if (distortionCursor && !distortionCursor.empty()) distortionCursor.html("");
        if (window.TexasGpuRaster && TexasGpuRaster.update) TexasGpuRaster.update({ mode: "none" });
        TexasRaster.update(null, "none");
        syncPerfDebugApp({ renderPath: "topo3d", gpuFailureReason: "-" });
        return;
    }
    const isWarpedMode = isWarpLikeMode(currentViewMode);
    const path = isWarpedMode ? warpPath : flatPath;
    if (!path) return;
    const landFillOpacity = currentViewMode === "satellite" ? 0.28 : currentViewMode === "topo2d" ? 0.35 : 1;
    const renderData = preview ? worldPreviewData : worldRenderData;
    countryGeometry.render(countryPathCache.get(path), renderData.features, (outline, features) => {
        landLayer.selectAll(".country").data(features).attr("d", outline);
        countryKeyboard?.refresh();
    });
    landLayer.selectAll(".country").style("fill-opacity", landFillOpacity);
    overlayLayer.style("display", preview ? "none" : null);
    if(overlayProjection){
        if(preview){if(overlayProjection.configure("preview",null,null))TexasLayers.invalidateGeometry();}
        else if(overlayProjection.configure(
            isWarpedMode?`warp|${TexasWarp.getGeometryVersion()}`:`flat|${lastFlatBaseProjection}|${lastFlatSize}`,
            path,isWarpedMode?{kind:"warp",snapshot:publishedSnapshot}:{kind:"flat",baseProjection:lastFlatBaseProjection,scale:flatProjection.scale(),translate:flatProjection.translate()}))TexasLayers.invalidateGeometry();
    }
    if (!preview) TexasLayers.renderFeatures(path);
    renderGrid(preview);
    if (preview || (isGestureZooming && lowPowerMode)) {
        heatmapLayer.style("display", "none");
        heatmapLayer.selectAll("circle").remove();
    } else {
        renderHeatmap();
    }
    if (isWarpedMode) {
        renderGhost(preview);
        const containerToggle = document.getElementById("toggle-container");
        containerLayer.style("display", containerToggle?.checked ? "block" : "none");
        applyClip();
        if (preview || (isGestureZooming && lowPowerMode)) {
            countiesLayer.style("display", "none");
        } else {
            renderTxCounties();
        }
        const containerPolygon = TexasWarp.getContainerPolygon() || [];
        const area = containerPolygon.length ? Math.abs(d3.polygonArea(containerPolygon)) : 0;
        const modeLabel=TexasWarp.getWarpMode()==="mesh"?"Mesh-to-Shape":"Radial-to-Shape";
        distortionMetrics.html(`<strong>Warp Metrics</strong><br>Mode: ${modeLabel}<br>Container Area: ${Math.round(area).toLocaleString()} px^2<br>Max Radius: ${Math.round(maxBoundaryDistance)} px`);
    } else {
        ghostLayer.style("display", "none");
        containerLayer.style("display", "none");
        containerBoundary.apply(false);
        if (preview || (isGestureZooming && lowPowerMode)) {
            countiesLayer.style("display", "none");
        } else {
            renderTxCounties();
        }
        distortionMetrics.html(`<strong>Flat Projection</strong><br>Base: ${document.getElementById("projection-select")?.value || "mercator"}`);
        if (distortionCursor && !distortionCursor.empty()) distortionCursor.html("");
    }
    const project = isWarpedMode ? TexasWarp.warpPoint : (flatProjection ? ((lon, lat) => flatProjection([lon, lat])) : null);
    renderPin();
    if (window.TexasQuiz) TexasQuiz.setProjector(project, {
        containerProjection, containerName: currentContainerName,
        mapProjection: isWarpedMode ? null : flatProjection,
        viewMode: currentViewMode, isWarpLike: isWarpedMode
    }, [currentViewMode, currentContainerName, width, height, TexasWarp.getGeometryVersion()].join("|"));
    if (window.TexasGeodesic) TexasGeodesic.setProjector(project, isWarpedMode ? null : flatProjection);
    updateGpuCountries();
    if (preview) {
        syncPerfDebugApp({ renderPath: "preview", gpuFailureReason: "-" });
        return;
    }
    renderImagery();
    if (currentViewMode === "compare" && flatPath) {
        compareGeometry.render(countryPathCache.get(flatPath), compareRenderData.features, outline => compareLandLayer.selectAll("path").attr("d", outline));
    }
}
function updateWorldDistortion(renderOptions = {}) {
    if (!renderOptions.workerResult && projectionJobs) projectionJobs.cancel();
    warpPath = TexasWarp.getWarpPath();
    ghostPath = TexasWarp.getGhostPath();
    if (!warpPath || !ghostPath) return;
    countryPathCache.invalidate(warpPath);
    if (renderOptions.workerResult) {
        const data = renderOptions.preview ? worldPreviewData : worldRenderData;
        countryPathCache.seed(warpPath, data.features, renderOptions.workerResult.paths);
    }
    maxBoundaryDistance = TexasWarp.getMaxBoundaryDistance();
    renderCurrentView(renderOptions);
}
function pinRadiusFor(scale) {
    const safe = Math.max(0.6, scale || 1);
    return Math.max(0.6, Math.min(1.4, 1 / safe));
}

function heatmapRadiusFor(scale) {
    const safe = Math.max(0.6, scale || 1);
    return Math.max(1.2, Math.min(4.2, 3.2 / safe));
}

function getWorldCoordsForScreenXY(mx, my) {
    let coords = null;
    const warpLike = isWarpLikeMode(currentViewMode);
    if (warpLike) coords = TexasWarp.warpInvertApprox(mx, my);
    else if (flatProjection) coords = flatProjection.invert([mx, my]);
    if (!coords || !Number.isFinite(coords[0]) || !Number.isFinite(coords[1])) return null;
    return coords;
}

/** @param {WarpPoint} coords @returns {WarpPoint|null} */
function getPinPoint(coords) {
    const point = isWarpLikeMode(currentViewMode)
        ? TexasWarp.warpPoint(...coords)
        : (flatProjection ? TexasGeodesicGeometry.point(flatProjection, coords) : null);
    return point && point.every(Number.isFinite) ? point : null;
}

function renderPin() {
    const point = lastClickCoords ? getPinPoint(lastClickCoords) : null;
    pinLayer.selectAll("circle.pin-hit").data(point ? [point] : []).join("circle")
        .attr("class", "pin-hit").attr("r", 12 / Math.max(0.6, currentZoom))
        .attr("cx", d => d[0]).attr("cy", d => d[1])
        .attr("aria-hidden", "true")
        .on("click", event => {
            if (TexasQuiz?.isActive?.() || TexasGeodesic?.isEnabled?.()) return;
            event.stopPropagation();lockInspectPin();
        });
    pinLayer.selectAll("circle.pin").data(point ? [point] : []).join("circle")
        .attr("class", "pin").attr("r", pinRadiusFor(currentZoom))
        .classed("inspect-locked",lockedPin)
        .attr("role","button").attr("tabindex","0")
        .attr("aria-label","Inspect pinned location")
        .attr("cx", d => d[0]).attr("cy", d => d[1])
        .on("click",event=>{
            if (TexasQuiz?.isActive?.() || TexasGeodesic?.isEnabled?.()) return;
            event.stopPropagation();lockInspectPin();
        })
        .on("keydown",event=>{
            if (event.key === "Enter" || event.key === " ") {event.preventDefault();lockInspectPin();}
        });
}

/** @param {WarpPoint|null} coords */
function updatePin(coords, knownLocation = null) {
    if (!coords && lockedPin) clearInspectLock(true);
    revealStats();
    lastClickCoords = coords;
    renderPin();
    if (!coords) lastPinLocationState = null;
    syncLearningPinnedContext();
    if (window.TexasPin) TexasPin.update(coords, coordsInfo, pinInfo, knownLocation);
    else coordsInfo.html(coords ? `Coordinates:<br>Lat: ${coords[1].toFixed(2)} deg, Lon: ${coords[0].toFixed(2)} deg` : "Coordinates:<br>Unavailable");
    if (coords) cursorReadout.set({coords:[...coords]});
    else cursorReadout.clear();
}

function wrapLongitude(lon) {
    let x = lon;
    while (x > 180) x -= 360;
    while (x < -180) x += 360;
    return x;
}

function clampLatitude(lat) {
    return Math.max(-89.999, Math.min(89.999, lat));
}

function haversineKm(a, b) {
    const toRad = (deg) => deg * Math.PI / 180;
    const R = 6371;
    const lon1 = toRad(a[0]);
    const lat1 = toRad(a[1]);
    const lon2 = toRad(b[0]);
    const lat2 = toRad(b[1]);
    const dLon = lon2 - lon1;
    const dLat = lat2 - lat1;
    const sinDLat = Math.sin(dLat / 2);
    const sinDLon = Math.sin(dLon / 2);
    const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function updateDistortionCursor(worldLonLat) {
    if (!distortionCursor || distortionCursor.empty()) return;
    if (!worldLonLat || !isWarpLikeMode(currentViewMode) || currentViewMode === "topo3d") {
        distortionCursor.html("");
        return;
    }

    const lon = wrapLongitude(worldLonLat[0]);
    const lat = clampLatitude(worldLonLat[1]);
    const delta = 0.5;
    const lon2 = wrapLongitude(lon + delta);
    const lat2 = clampLatitude(lat + delta);

    const p0 = TexasWarp.warpPoint(lon, lat);
    const pLon = TexasWarp.warpPoint(lon2, lat);
    const pLat = TexasWarp.warpPoint(lon, lat2);
    const pxLon = Math.hypot(pLon[0] - p0[0], pLon[1] - p0[1]);
    const pxLat = Math.hypot(pLat[0] - p0[0], pLat[1] - p0[1]);
    const kmLon = haversineKm([lon, lat], [lon2, lat]);
    const kmLat = haversineKm([lon, lat], [lon, lat2]);
    const sLon = kmLon > 1e-6 ? pxLon / kmLon : null;
    const sLat = kmLat > 1e-6 ? pxLat / kmLat : null;
    if (!sLon || !sLat || !Number.isFinite(sLon) || !Number.isFinite(sLat)) {
        distortionCursor.html(`<strong>Cursor</strong> lat ${lat.toFixed(2)}, lon ${lon.toFixed(2)}<br>Scale: n/a`);
        return;
    }
    const stretch = Math.max(sLon, sLat) / Math.max(1e-9, Math.min(sLon, sLat));
    distortionCursor.html(`<strong>Cursor</strong> lat ${lat.toFixed(2)}, lon ${lon.toFixed(2)}<br>lon ${sLon.toFixed(3)} px/km, lat ${sLat.toFixed(3)} px/km, stretch ${stretch.toFixed(2)}x`);
}

function updateContainer(name, data = null, preservePending = false) {
    const options = TexasUI.readDistortionOptions();
    const feature = data || (name === "Texas" ? texasFeature :
        statesDataLocal.features.find(f => f.properties.name === name) ||
        worldDataLocal.features.find(f => f.properties.name === name));
    if (!feature) throw new Error(`Unknown container: ${name}`);
    const current=containerRequests.current();
    const request=preservePending&&current?.value.name===name&&current.value.feature===feature?
        containerRequests.refresh():containerRequests.replace({name,feature});
    projectionWorker.postMessage({type:"container",revision:request.revision,feature,width,height});
    requestProjection(options,"commit");
    return request.completion;
}

function publishContainer(request,prepared) {
    const {name,feature} = request.value;
    const projection=d3.geoMercator().scale(prepared.container.scale).translate(prepared.container.translate);
    const path=d3.geoPath().projection(projection);
    const bounds=prepared.snapshot.bounds;
    currentViewMode=document.getElementById("view-mode")?.value || currentViewMode;
    if(currentViewMode!=="topo3d")last2DMode=currentViewMode;
    TexasViewModes.setMode(currentViewMode);
    currentContainerName=name;currentContainerData=feature;
    containerProjection=projection;containerPath=path;
    txX0=bounds.x0;txY0=bounds.y0;txX1=bounds.x1;txY1=bounds.y1;
    containerLayer.selectAll("path").data([feature]).join("path")
        .attr("d",prepared.container.path).attr("fill","none").attr("stroke","#bf5700").attr("stroke-width",2)
        .style("filter","drop-shadow(0 0 5px rgba(0,0,0,0.5))");
    svg.select("#container-clip path").datum(feature).attr("d",prepared.container.path);
    containerBoundary.updatePath();
    d3.select("#main-title").text(`The ${name} Projection`);
    const label=document.getElementById("container-current");if(label)label.textContent=name;
    const select=document.getElementById("container-select");if(select)select.value=name;
    if(window.TexasShapePicker)TexasShapePicker.setCurrent(name);
    TexasViewModes.setContainerName(name);
}

function buildInspectPanelHtml(baseHtml, weatherHtml, locked) {
    if (!locked) return `${baseHtml}${weatherHtml || ""}`;
    return [
        "<div class=\"inspect-lock-row\">",
        "<span class=\"inspect-lock-label\">Inspect locked</span>",
        "<button id=\"inspect-clear-btn\" type=\"button\" class=\"inspect-clear-btn\">Close</button>",
        "</div>",
        baseHtml,
        weatherHtml || "",
        "<div class=\"inspect-lock-hint\">Tap Close or tap map background to clear.</div>"
    ].join("");
}

function bindInspectClearButton() {
    const btn = document.getElementById("inspect-clear-btn");
    if (!btn) return;
    btn.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        clearInspectLock(true);
    }, { once: true });
}

function setHoverWithWeather(baseHtml, lon, lat, options = {}) {
    revealStats();
    const locked = !!options.locked;
    TexasLayers.setLastCountryHtml(baseHtml);
    lastHoverHtml = baseHtml;
    lastHoverCoords = [lon, lat];
    const render = (weatherHtml) => {
        hoverInfo.html(buildInspectPanelHtml(baseHtml, weatherHtml, locked));
        if (locked) bindInspectClearButton();
    };
    if (!window.TexasWeather || !TexasWeather.isEnabled()) {
        render("");
        return;
    }
    const token = ++hoverToken;
    render(TexasWeather.getLoadingHtml());
    TexasWeather.getWeatherHtml(lat, lon).then((weatherHtml) => {
        if (token !== hoverToken) return;
        render(weatherHtml);
    });
}

function clearInspectLock(clearHover = false) {
    lockedCountry = null;
    lockedCity = null;
    lockedPin = false;
    landLayer.selectAll(".country").classed("inspect-locked", false);
    countryKeyboard?.setSelected(null);
    TexasLayers.selectCity(null);
    pinLayer.selectAll("circle.pin").classed("inspect-locked",false);
    hoverToken += 1;
    isHoveringCountry = false;
    if (clearHover) {
        lastHoverHtml = null;
        lastHoverCoords = null;
        hoverInfo.html("Tap or hover to explore.");
    }
}

function lockInspectCountry(feature) {
    clearInspectLock(false);
    statsDisclosure?.setExpanded(true);
    lockedCountry = feature;
    landLayer.selectAll(".country").classed("inspect-locked", d => d === feature);
    countryKeyboard?.setSelected(feature);
    isHoveringCountry = true;
    const baseHtml = TexasLayers.getHoverHtml(feature);
    const centroid = d3.geoCentroid(feature);
    setHoverWithWeather(baseHtml, centroid[0], centroid[1], { locked: true });
}

function lockInspectCity(feature) {
    if (lockedCity && lockedCity.geometry?.coordinates?.join(',') === feature.geometry?.coordinates?.join(',') &&
        lockedCity.properties?.name === feature.properties?.name) {clearInspectLock(true);return;}
    clearInspectLock(false);
    const coords = feature.geometry?.coordinates;
    if (!coords || !coords.every(Number.isFinite)) return;
    statsDisclosure?.setExpanded(true);
    lockedCity = feature;
    TexasLayers.selectCity(feature);
    const props = feature.properties || {};
    const country = props.adm0name || props.sov0name || '';
    updatePin(coords,{
        ok:true,place:props.name || 'City',region:'',country,countryCode:'',
        isUsOrCa:false,postal:'',source:'Map city data'
    });
    isHoveringCountry = true;
    setHoverWithWeather(TexasLayers.getCityHoverHtml(feature),coords[0],coords[1],{locked:true});
}

function lockInspectPin() {
    if (!lastClickCoords) return;
    if (lockedPin) {clearInspectLock(true);return;}
    clearInspectLock(false);
    statsDisclosure?.setExpanded(true);
    lockedPin = true;
    pinLayer.selectAll("circle.pin").classed("inspect-locked",true);
    hoverInfo.html(buildInspectPanelHtml(pinInfo.html(),"",true));
    bindInspectClearButton();
}
window.addEventListener("txproj:city-selected",event=>{
    const feature=event.detail.feature;
    if (!TexasQuiz?.isActive?.() && !TexasGeodesic?.isEnabled?.()) {
        lockInspectCity(feature);
        return;
    }
    const coords=feature.geometry?.coordinates;
    const point=coords ? getPinPoint(coords) : null;
    if (!point) return;
    routeMapClick(new MouseEvent("click"),null,{
        mx:point[0],my:point[1],screenXY:point,worldLonLat:coords,
        containerLonLat:containerProjection?.invert(point) || null
    });
});

function buildMapClickPayload(event) {
    const [mx, my] = d3.pointer(event, mainG.node());
    const coords = getWorldCoordsForScreenXY(mx, my);
    const containerCoords = containerProjection ? containerProjection.invert([mx, my]) : null;
    return {
        mx,
        my,
        screenXY: [mx, my],
        worldLonLat: coords,
        containerLonLat: containerCoords
    };
}

function routeMapClick(event, clickedCountryFeature = null, keyboardPayload = null) {
    if(clickedCountryFeature && !keyboardPayload && !containerBoundary.containsPointer(event))clickedCountryFeature=null;
    ++notebookRestoreVersion;
    const payload = keyboardPayload || buildMapClickPayload(event);
    const fallbackWorldLonLat = clickedCountryFeature ? d3.geoCentroid(clickedCountryFeature) : null;
    const worldLonLat = payload.worldLonLat || fallbackWorldLonLat;

    if (window.TexasQuiz && TexasQuiz.isActive && TexasQuiz.isActive()) {
        const handled = TexasQuiz.handleMapClick({
            screenXY: payload.screenXY,
            worldLonLat,
            containerLonLat: payload.containerLonLat,
            zoomScale: currentZoom
        });
        if (handled) {
            syncLearningQuizProgress();
            return;
        }
    }

    if (clickedCountryFeature && allowClickContainer) {
        revealStats();
        updateContainer(clickedCountryFeature.properties.name, clickedCountryFeature);
        return;
    }

    if (window.TexasGeodesic && TexasGeodesic.isEnabled && TexasGeodesic.isEnabled()) {
        const handled = TexasGeodesic.handleMapClick({ screenXY: payload.screenXY, worldLonLat });
        if (handled) return;
    }

    if (clickedCountryFeature) {
        revealStats();
        updatePin(worldLonLat);
        if (lockedCountry === clickedCountryFeature) {
            clearInspectLock(true);
            return;
        }
        lockInspectCountry(clickedCountryFeature);
        return;
    }

    if (lockedCountry || lockedCity || lockedPin) {
        clearInspectLock(true);
        dismissStats();
        return;
    }

    updatePin(payload.worldLonLat);
    dismissStats();
}

countryHover = TexasBoundaryHover.create({
    contains: event => !(lockedCountry || lockedCity || lockedPin) && containerBoundary.containsPointer(event),
    enter: (event, feature, node) => {
        revealStats();isHoveringCountry=true;
        tooltip.style("display","block").text(feature.properties.name);
        d3.select(node).style("fill","#bf5700");updateGpuCountries();
        const centroid=d3.geoCentroid(feature);
        setHoverWithWeather(TexasLayers.getHoverHtml(feature),centroid[0],centroid[1]);
    },
    move: event => tooltip.style("left",(event.pageX+10)+"px").style("top",(event.pageY-10)+"px"),
    leave: (feature,node) => {
        d3.select(node).style("fill",null).attr("fill",TexasLayers.getCountryFill(feature,feature.__colorIndex));
        updateGpuCountries();
        tooltip.style("display","none");
        if(lockedCountry || lockedCity || lockedPin)return;
        hoverToken+=1;isHoveringCountry=false;
    }
});
landLayer.selectAll(".country").data(worldRenderData.features).join("path")
    .attr("class", "country").attr("d", "")
    .each((d, i) => { d.__colorIndex = i; })
    .attr("fill", (d, i) => TexasLayers.getCountryFill(d, i))
    .on("click", (event, d) => {event.stopPropagation();routeMapClick(event,d);})
    .on("mouseover", (event,d) => countryHover.move(event,d,event.currentTarget))
    .on("mousemove", (event,d) => countryHover.move(event,d,event.currentTarget))
    .on("mouseout", event => countryHover.leave(event.currentTarget));
countryKeyboard = TexasCountryKeyboard.create(landLayer.selectAll(".country").nodes(), node => {
    const feature = d3.select(node).datum();
    const worldLonLat = d3.geoCentroid(feature);
    const path = isWarpLikeMode(currentViewMode) ? warpPath : flatPath;
    const point = path?.centroid(feature);
    if (!point?.every(Number.isFinite)) {
        lockInspectCountry(feature);
        return;
    }
    routeMapClick(new MouseEvent("click"), feature, {
        mx:point[0],my:point[1],screenXY:point,worldLonLat,
        containerLonLat:containerProjection?.invert(point) || null
    });
});
ghostLayer.selectAll(".ghost-country").data(worldDataLocal.features).join("path").attr("class", "ghost-country").attr("d", "");
svg.on("click", function(event) {
    routeMapClick(event, null);
});
const stateSelect = d3.select("#opt-states");
statesDataLocal.features.sort((a,b) => a.properties.name.localeCompare(b.properties.name)).forEach(s => { if (s.properties.name !== "Texas") stateSelect.append("option").attr("value", s.properties.name).text(s.properties.name); });
const countrySelect = d3.select("#opt-countries");
worldDataLocal.features.sort((a,b) => a.properties.name.localeCompare(b.properties.name)).forEach(c => { countrySelect.append("option").attr("value", c.properties.name).text(c.properties.name); });

const containerCurrentEl = document.getElementById("container-current"); if (containerCurrentEl) containerCurrentEl.textContent = currentContainerName;
if (window.TexasShapePicker) {
    const pickerItems = [];
    pickerItems.push({ name: "Texas", group: "custom" });
    statesDataLocal.features
        .map(f => f.properties.name)
        .filter(n => !!n && n !== "Texas")
        .sort((a, b) => a.localeCompare(b))
        .forEach(name => pickerItems.push({ name, group: "state" }));
    worldDataLocal.features
        .map(f => f.properties.name)
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b))
        .forEach(name => pickerItems.push({ name, group: "country" }));

    TexasShapePicker.init({
        openButton: document.getElementById("container-picker-btn"),
        modal: document.getElementById("shape-picker"),
        backdrop: document.getElementById("shape-picker-backdrop"),
        closeButton: document.getElementById("shape-picker-close"),
        searchInput: document.getElementById("shape-picker-search"),
        results: document.getElementById("shape-picker-results"),
        currentLabel: containerCurrentEl,
        onSelect: (name) => updateContainer(name)
    });
    TexasShapePicker.setItems(pickerItems);
    TexasShapePicker.setCurrent(currentContainerName);
}

const placeSearch = TexasPlaceSearch.create({
    input:document.getElementById('country-search'),list:document.getElementById('search-list'),
    status:document.getElementById('search-status'),retry:document.getElementById('search-retry'),
    countries:worldDataLocal.features.map(feature=>feature.properties.name),workerFactory:()=>new Worker('place-search-worker.js'),
    getIntent:()=>`${notebookRestoreVersion}:${placeSearchIntent}`,
    isReady:()=>mapContainer.getAttribute('aria-busy')!=='true',
    onSelect(place){
        const feature=place.kind==='country'?worldDataLocal.features.find(f=>f.properties.name===place.name):
            {type:'Feature',properties:{name:place.name},geometry:{type:'Point',coordinates:[place.lon,place.lat]}};
        if(!feature)return false;
        ++notebookRestoreVersion;
        const modeForPath = currentViewMode === "topo3d" ? last2DMode : currentViewMode; if (currentViewMode === "topo3d") { const modeSelect = document.getElementById("view-mode"); if (modeSelect) { modeSelect.value = last2DMode; modeSelect.dispatchEvent(new Event("change")); } }
        const path = isWarpLikeMode(modeForPath) ? warpPath : flatPath;
        const coords = path?.centroid(feature);
        if(!coords||!coords.every(Number.isFinite))return false;
        setZoomTransform(d3.zoomIdentity.translate(width/2,height/2).scale(place.kind==='city'?8:4).translate(-coords[0],-coords[1]));
        if (place.kind === 'country') lockInspectCountry(feature);
        else lockInspectCity(feature);
        return true;
    }
});
/** @type {{x:number,y:number,k:number}|null} */
let hitTestStart = null;
window.addEventListener("blur", () => mapContainer.classList.remove("is-moving"));
const zoom = d3.zoom()
    .scaleExtent([ZOOM_SCALE_MIN, ZOOM_SCALE_MAX])
    .filter(event => {
        if ((event.type === "mousedown" || event.type === "touchstart") &&
            event.target?.closest?.(".city,.city-hit,.pin,.pin-hit")) return false;
        return (!event.ctrlKey || event.type === "wheel") && !event.button;
    })
    .on("start", (event) => {
        hitTestStart = event.transform;
        mapContainer.classList.remove("is-moving");
        if (event.sourceEvent) ++notebookRestoreVersion;
        if (zoomGestureEndTimer) {
            clearTimeout(zoomGestureEndTimer);
            zoomGestureEndTimer = null;
        }
        setGestureZooming(true);
    })
    .on("zoom", (e) => {
        if (["mousemove", "touchmove"].includes(e.sourceEvent?.type) && hitTestStart && !mapContainer.classList.contains("is-moving") &&
            (e.transform.x !== hitTestStart.x || e.transform.y !== hitTestStart.y || e.transform.k !== hitTestStart.k)) mapContainer.classList.add("is-moving");
        queueZoomFrame(e.transform);
    })
    .on("end", (e) => {
        hitTestStart = null;
        mapContainer.classList.remove("is-moving");
        const k = e && e.transform ? e.transform.k : currentZoom;
        if (pendingZoomTransform) applyPendingZoomFrame();
        heatmapLayer.selectAll("circle.heat-dot").attr("r", heatmapRadiusFor(k));
        clearZoomUiTimer();
        syncZoomControls(k);
        zoomGestureEndTimer = setTimeout(() => {
            zoomGestureEndTimer = null;
            setGestureZooming(false);
            const transform = d3.zoomTransform(svg.node());
            TexasLayers.refreshViewport({ x: transform.x, y: transform.y, k: transform.k, width, height });
            if (needsGestureRestore && !renderedPreview) {
                needsGestureRestore = false;
                if (lowPowerMode) { renderHeatmap(); renderTxCounties(); }
            }
            if (needsImageryRestore) {
                needsImageryRestore = false;
                if (currentViewMode === "satellite" || currentViewMode === "topo2d") renderImagery();
            }
        }, 60);
    });
svg.call(zoom);
if (compareHandle && mapContainer) {
    TexasCompareDivider.create({handle:compareHandle,map:mapContainer,getSplit:()=>compareSplit,onSplit:setCompareSplit,
        onStart:()=>{
            isCompareDragging = true;
            syncPerfDebugApp();
        },
        onStop:()=>{
            isCompareDragging = false;
            syncPerfDebugApp();
            try { localStorage.setItem("txproj.compareSplit.v1",String(compareSplit)); }
            catch(error) { console.warn("Compare position could not be saved",error); }
            syncComparePerformanceUi();
            if (currentViewMode === "satellite" || currentViewMode === "topo2d") renderImagery();
        }
    });
}
svg.on("mousemove", (event) => {
    cursorReadout.set({clientX:event.clientX,clientY:event.clientY});
});
svg.on("mouseleave", () => cursorReadout.clear());
document.addEventListener("keydown", (e) => {
    if (e.target && e.target.matches && e.target.matches("input, select, textarea, [contenteditable]")) return;
    switch (e.key.toLowerCase()) {
        case "escape":
            if (closeTopOverlay()) {
                e.preventDefault();
            }
            break;
        case "r": ++notebookRestoreVersion; svg.transition().duration(750).call(zoom.transform, d3.zoomIdentity); break;
        case "c": document.getElementById("toggle-clip")?.click(); break;
        case "g": document.getElementById("toggle-ghost")?.click(); break;
        case "h": document.getElementById("toggle-grid")?.click(); break;
    }
});

function bindBackButtonExit() {
    const handler = (event) => {
        if (closeTopOverlay()) {
            if (event) event.preventDefault();
            return;
        }

        const appPlugin = window.Capacitor?.Plugins?.App;
        if (appPlugin?.exitApp) {
            appPlugin.exitApp();
            if (event) event.preventDefault();
        }
    };

    if (window.Capacitor?.Plugins?.App?.addListener) {
        window.Capacitor.Plugins.App.addListener("backButton", handler);
        return;
    }

    window.addEventListener("backbutton", (event) => {
        handler(event);
    }, { passive: false });
}
d3.select("#theme-select").on("change", (e) => document.body.className = e.target.value);
d3.select("#skin-select").on("change", (e) => {
    currentSkinId = e.target.value;
    TexasLayers.setSkin(currentSkinId);
});
const projectionPresets = document.getElementById("projection-presets");
if (projectionPresets) {
    projectionPresets.addEventListener("click", (e) => {
        const btn = e.target && e.target.closest ? e.target.closest("button[data-projection]") : null;
        if (!btn) return;
        const select = document.getElementById("projection-select");
        if (!select) return;
        select.value = btn.dataset.projection || "mercator";
        select.dispatchEvent(new Event("change"));
    });
}
d3.select("#container-select").on("change", (e) => updateContainer(e.target.value));
d3.select("#toggle-click-container").on("change", (e) => { allowClickContainer = e.target.checked; });
d3.select("#toggle-container").on("change", (e) => { if (isWarpLikeMode(currentViewMode)) containerLayer.style("display", e.target.checked ? "block" : "none"); });
d3.select("#toggle-clip").on("change", updateClipping);
d3.select("#toggle-ghost").on("change", () => renderGhost());
d3.select("#toggle-grid").on("change", () => renderGrid());
d3.select("#toggle-heatmap").on("change", (e) => { heatmapEnabled = e.target.checked; renderHeatmap(); });
d3.select("#toggle-tx-counties").on("change", renderTxCounties);
d3.select("#choropleth-select").on("change", (e) => {
    TexasLayers.setChoropleth(e.target.value);
    TexasUI.updateLegend(TexasLayers.getChoroplethInfo());
});
d3.select("#toggle-rivers").on("change", (e) => TexasLayers.setFeatureToggle("rivers", e.target.checked));
d3.select("#toggle-lakes").on("change", (e) => TexasLayers.setFeatureToggle("lakes", e.target.checked));
d3.select("#toggle-roads").on("change", (e) => TexasLayers.setFeatureToggle("roads", e.target.checked));
d3.select("#toggle-cities").on("change", (e) => TexasLayers.setFeatureToggle("cities", e.target.checked));
d3.select("#toggle-peaks").on("change", (e) => TexasLayers.setFeatureToggle("peaks", e.target.checked));
d3.select("#toggle-sidebar-btn").on("click", () => setSidebarHidden(!sidebar || !sidebar.classList.contains("hidden")));
if (sidebarCloseButton) sidebarCloseButton.addEventListener("click", () => setSidebarHidden(true));
if (sidebarBackdrop) sidebarBackdrop.addEventListener("click", () => setSidebarHidden(true));
window.addEventListener("txproj:terrain-zoom", () => { if (currentViewMode === "topo3d") syncMapZoomControls(); });
if (zoomInButton) zoomInButton.addEventListener("click", () => zoomByFactor(ZOOM_SCALE_STEP));
if (zoomOutButton) zoomOutButton.addEventListener("click", () => zoomByFactor(1 / ZOOM_SCALE_STEP));
if (zoomResetButton) zoomResetButton.addEventListener("click", resetZoom);
if (statsPanel) {
    statsPanel.setAttribute("aria-hidden", "false");
    statsPanel.addEventListener("click", (event) => event.stopPropagation());
}
d3.select("#btn-reset").on("click", () => {
    ++notebookRestoreVersion;
    if (currentViewMode === "topo3d" && window.TexasTopo3D) {
        TexasTopo3D.resetView();
        return;
    }
    svg.transition().duration(750).call(zoom.transform, d3.zoomIdentity);
});
d3.select("#view-mode").on("change", (e) => {
    ++placeSearchIntent;
    currentViewMode = e.target.value;
    if (currentViewMode !== "topo3d") last2DMode = currentViewMode;
    TexasViewModes.setMode(currentViewMode);
    quizSyncContext();
    renderCurrentView();
    syncLearningPinnedContext();
});
d3.select("#toggle-weather").on("change", (e) => {
    if (window.TexasWeather) TexasWeather.setEnabled(e.target.checked);
    TexasViewModes.setWeatherEnabled(e.target.checked);
    if (window.TexasPin) TexasPin.update(lastClickCoords, coordsInfo, pinInfo);
});
const weatherProviderSelect = document.getElementById("weather-provider");
if (weatherProviderSelect) {
    const syncWeatherProvider = () => {
        const provider = weatherProviderSelect.value;
        if (window.TexasWeather) TexasWeather.setProvider(provider);
        TexasViewModes.setWeatherProvider(provider);
        if (isHoveringCountry && lastHoverCoords && lastHoverHtml) {
            setHoverWithWeather(lastHoverHtml, lastHoverCoords[0], lastHoverCoords[1]);
        }
        if (window.TexasPin) TexasPin.update(lastClickCoords, coordsInfo, pinInfo);
    };
    weatherProviderSelect.addEventListener("change", syncWeatherProvider);
    syncWeatherProvider();
}
const topoExaggerationInput = document.getElementById("topo-exaggeration");
const topoExaggerationValue = document.getElementById("topo-exaggeration-value");
if (topoExaggerationInput) {
    const syncTopoExaggeration = () => {
        const value = parseFloat(topoExaggerationInput.value);
        if (topoExaggerationValue) topoExaggerationValue.textContent = value.toFixed(1);
        if (topoInitialized && window.TexasTopo3D) TexasTopo3D.setExaggeration(value);
    };
    topoExaggerationInput.addEventListener("input", syncTopoExaggeration);
    syncTopoExaggeration();
}
function applyLowPowerDefaults() {
    if (!lowPowerMode) return;
    const clipToggle = document.getElementById("toggle-clip");
    if (clipToggle) clipToggle.checked = true;
    const gridToggle = document.getElementById("toggle-grid");
    if (gridToggle) gridToggle.checked = false;
    const heatmapToggle = document.getElementById("toggle-heatmap");
    if (heatmapToggle) {
        heatmapToggle.checked = false;
        heatmapEnabled = false;
    }
    const ghostToggle = document.getElementById("toggle-ghost");
    if (ghostToggle) {
        ghostToggle.checked = false;
        ghostLayer.style("display", "none");
    }
    const mobileHeavyOverlays = [
        ["toggle-rivers", "rivers"],
        ["toggle-lakes", "lakes"],
        ["toggle-roads", "roads"],
        ["toggle-cities", "cities"],
        ["toggle-peaks", "peaks"],
        ["toggle-tx-counties", null]
    ];
    mobileHeavyOverlays.forEach(([id, feature]) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.checked = false;
        if (feature) TexasLayers.setFeatureToggles({ [feature]: false }, { render: false });
    });
}
applyLowPowerDefaults();
/** @param {boolean} [updateColors] */
function updateGpuCountries(updateColors = true) {
    if (!gpuCountryPainter) return;
    const enabled = currentViewMode === "warped" && gpuCountryVersion === TexasWarp.getGeometryVersion();
    gpuCountryPainter.setVisible(enabled);
    if (!enabled) return;
    const transform = d3.zoomTransform(svg.node());
    gpuCountryPainter.setView({width,height,x:transform.x,y:transform.y,k:transform.k,clip:lowPowerMode || document.getElementById("toggle-clip")?.checked ? TexasWarp.getClipPolygon() : null});
    gpuComposition.sync();
    if (!updateColors) return;
    const nodes = landLayer.selectAll(".country").nodes();
    const colors = new Float32Array(nodes.length*4);
    nodes.forEach((node,i)=>{
        const color = d3.color(node.style.fill || node.getAttribute("fill") || "#888")?.rgb();
        colors.set(color ? [color.r/255,color.g/255,color.b/255,1] : [.5,.5,.5,1],i*4);
    });
    gpuCountryPainter.setColors(colors);
}
if (useGpuVector) {
    gpuComposition = TexasMapComposition.create({host:warpPaneInner,main:mainG.node(),world:worldGroup.node(),ghost:ghostLayer.node(),grid:gridLayer.node(),clip:svg.select("#container-clip").node(),mask:svg.select("#container-alpha-mask").node()});
    const gpuNotice = document.createElement("div");
    gpuNotice.id = "gpu-vector-status";
    gpuNotice.setAttribute("role", "status");
    mapContainer.appendChild(gpuNotice);
    gpuCountryPainter = TexasGpuVector.create({host:warpPaneInner,onStatus:(active,error)=>{
        warpPaneInner.classList.toggle("gpu-vector-active",active);
        gpuComposition.setActive(active);
        gpuNotice.textContent = error ? `GPU country preview unavailable: ${error}` : "";
    }});
    window.__txGpuCountries = gpuCountryPainter;
    window.addEventListener("txproj:country-appearance",()=>updateGpuCountries());
}
overlayProjection=TexasOverlayProjection.create({worker:new Worker("overlay-worker.js"),
    onBusy:busy=>{
        if(busy)TexasViewModes.setLoading("overlay-error",false);
        TexasViewModes.setLoading("overlay-projection",busy,"Preparing map layers");
    },
    onError:message=>TexasViewModes.setLoading("overlay-error",true,`Map layers unavailable: ${message}`)});
TexasLayers.setGeometryProvider(overlayProjection);
window.__txOverlayProjection=overlayProjection;
const projectionWorker = TexasStartup.worker;
projectionWorker.postMessage({ type: "init", datasets: { full: worldRenderData.features, preview: worldPreviewData.features } });
const projectionStatus = document.createElement("div");
projectionStatus.id = "projection-status";
projectionStatus.setAttribute("role", "status");
projectionStatus.setAttribute("aria-live", "polite");
mapContainer.appendChild(projectionStatus);
projectionJobs = TexasProjectionJobs.create({
    worker: projectionWorker,
    onBusy: busy => {
        mapContainer.setAttribute("aria-busy", String(busy));
        cursorReadout.setBusy(busy);
        if(busy)projectionSearchFailed=false;
        else queueMicrotask(()=>placeSearch.mapReady(projectionSearchFailed));
        if (busy) projectionStatus.textContent = "Updating map…";
        else if (projectionStatus.textContent === "Updating map…") projectionStatus.textContent = "";
    },
    onError: message => { projectionSearchFailed=true; containerRequests.fail(); projectionStatus.textContent = `Map update failed: ${message}`; },
    onResult: (result, payload, version) => {
        const publishStarted = performance.now();
        if (result.kind === "analysis") {
            if (payload.geometryVersion !== TexasWarp.getGeometryVersion()) return;
            if (result.heatmap) publishHeatmap(result.heatmap);
            if (result.gridPaths) preparedGrid={version:payload.geometryVersion,step:result.gridStep,paths:result.gridPaths};
            renderGrid();
            renderHeatmap();
            window.__txAnalysisReceipt={version,geometryVersion:payload.geometryVersion,gridStep:result.gridStep,heatmap:!!result.heatmap,elapsedMs:performance.now()-payload.requestedAt,computeMs:result.computeMs,publishMs:performance.now()-publishStarted};
            return;
        }
        countryHover?.clear();TexasLayers.clearHover();
        const container=containerRequests.current();
        const changedContainer=container && payload.containerRevision===container.revision && containerRequests.published()!==container.revision;
        TexasWarp.publishPrepared(result.snapshot, result.inverseGrid, worldDataLocal);
        if (changedContainer) publishContainer(container,result);
        publishedSnapshot=result.snapshot;
        if (result.heatmap) publishHeatmap(result.heatmap);
        preparedRaster = result.raster && payload.raster ? {version:TexasWarp.getGeometryVersion(),...payload.raster,vertices:result.raster} : null;
        if (result.vector && gpuCountryPainter) {
            gpuCountryVersion = TexasWarp.getGeometryVersion();
            gpuCountryPainter.setGeometry(result.vector);
        }
        preparedGrid = { version: TexasWarp.getGeometryVersion(), step: payload.gridStep, paths: result.gridPaths };
        const options = result.snapshot.options;
        if (!flatPath || lastFlatBaseProjection !== options.baseProjection || lastFlatSize!==`${width}|${height}`) buildFlatPath(options.baseProjection);
        updateWorldDistortion({ preview: payload.preview, workerResult: result });
        if (!payload.preview) {
            quizSyncContext();syncLearningPinnedContext();
            if (container && payload.containerRevision===container.revision) containerRequests.publish(container.revision);
        }
        window.__txProjectionReceipt = { version, preview: payload.preview, elapsedMs: performance.now() - payload.requestedAt, computeMs: result.computeMs, publishMs: performance.now() - publishStarted };
        const receipt = window.__txProjectionReceipt;
        requestAnimationFrame(() => requestAnimationFrame(() => {
            if (window.__txProjectionReceipt === receipt) receipt.presentedMs = performance.now() - payload.requestedAt;
        }));
    }
});
TexasStartup.connectWorker();
function requestProjection(options, phase) {
    ++placeSearchIntent;
    const container=containerRequests.current();
    const requestedMode=document.getElementById("view-mode")?.value || currentViewMode;
    if (!container) {
        TexasWarp.setOptions(options, { rebuildInverse: false });
        if (!flatPath || lastFlatBaseProjection !== options.baseProjection) buildFlatPath(options.baseProjection);
        return;
    }
    projectionJobs.submit({ options, heatmap:heatmapEnabled, containerRevision:container.revision, vector:useGpuVector, raster:requestedMode === "satellite" || requestedMode === "topo2d" ? {width,height,step:lowPowerMode?12:8} : undefined, preview: phase === "preview", gridStep: phase !== "preview" && document.getElementById("toggle-grid")?.checked ? (lowPowerMode ? 36 : 20) : 0, requestedAt: performance.now() });
}
TexasUI.bindDistortionControls(requestProjection);
initLearningUi();
const mapShareStatus = document.getElementById("map-share-status");
const mapShareUrl = document.getElementById("map-share-url");
const mapCopyLink = document.getElementById("map-copy-link");
const mapExportSvg = document.getElementById("map-export-svg");
const mapExportPng = document.getElementById("map-export-png");
function hasSelectOption(id, value) {
    const select = document.getElementById(id);
    return !!select && Array.from(select.options).some(option => option.value === value);
}
async function applySharedMapState(state) {
    for (const [id,value] of [["container-select",state.containerName],["theme-select",state.theme],
        ["skin-select",state.skin],["choropleth-select",state.choropleth]]) {
        if (!hasSelectOption(id,value)) throw new Error(`Map link contains an unavailable ${id.replace("-select","")}.`);
    }
    setSelectValue("theme-select",state.theme);
    document.getElementById("theme-select").dispatchEvent(new Event("change"));
    setSelectValue("skin-select",state.skin);
    document.getElementById("skin-select").dispatchEvent(new Event("change"));
    const completion = applyLearningPreset({preset:{...state,quizMode:"off"}});
    setCheckboxValue("toggle-container",state.showBorder);
    setCheckboxValue("toggle-clip",state.clip);
    setCompareSplit(state.compareSplit);
    await completion;
    renderCurrentView();
}
mapCopyLink?.addEventListener("click", async () => {
    try {
        const state = TexasMapShareState.capture(document,currentContainerName,compareSplit);
        const url = TexasMapShareState.urlFor(state,location.href);
        mapShareUrl.value = url;
        mapShareUrl.hidden = false;
        const local = isAndroidCapacitor || ["localhost","127.0.0.1"].includes(location.hostname);
        try {
            await navigator.clipboard.writeText(url);
            mapShareStatus.textContent = local ? "Map link copied. This local address opens only where the app is served." : "Map link copied.";
        } catch {
            mapShareUrl.focus();mapShareUrl.select();
            mapShareStatus.textContent = "Select and copy the map link above.";
        }
    } catch (error) {
        mapShareStatus.textContent = error instanceof Error ? error.message : "Could not create a map link.";
    }
});
async function exportMap(format) {
    const button = format === "svg" ? mapExportSvg : mapExportPng;
    button.disabled = true;
    try {
        if (!["warped","flat","compare"].includes(currentViewMode)) {
            throw new Error("Switch to Texas Map, World Map, or Compare Maps to export the vector map.");
        }
        if (mapContainer.getAttribute("aria-busy") === "true") throw new Error("Wait for the map to finish updating before exporting.");
        if (useGpuVector || urlParams?.get("lineRenderer") === "gpu") throw new Error("Switch off the GPU preview before exporting this map.");
        const settings = TexasMapShareState.capture(document,currentContainerName,compareSplit);
        const serialized = TexasMapExport.buildSvg(svg.node(),width,height,settings,{
            left:currentViewMode === "compare" ? compareSvg.node() : undefined,
            split:compareSplit,background:getComputedStyle(mapContainer).backgroundColor
        });
        const data = format === "svg" ? serialized : TexasMapExport.embedPngSettings(
            await TexasMapExport.pngFromSvg(serialized),settings);
        const filename = `texas-projection-map-${new Date().toISOString().slice(0,10)}.${format}`;
        mapShareStatus.textContent = await TexasMapExport.save(format,data,filename);
    } catch (error) {
        mapShareStatus.textContent = error instanceof Error ? error.message : "Map could not be exported.";
    } finally {button.disabled = false;}
}
mapExportSvg?.addEventListener("click",()=>exportMap("svg"));
mapExportPng?.addEventListener("click",()=>exportMap("png"));
try {
    const linkedState = TexasMapShareState.parse(location.hash);
    if (linkedState) {
        applySharedMapState(linkedState).then(() => {
            mapShareStatus.textContent = "Map settings restored from the link.";
        }).catch(error => {
            mapShareStatus.textContent = error instanceof Error ? error.message : "Map link could not be restored.";
            if (!initialPresetApplied) updateContainer("Texas");
        });
    } else if (!initialPresetApplied) updateContainer("Texas");
} catch (error) {
    mapShareStatus.textContent = error instanceof Error ? error.message : "Map link could not be read.";
    if (!initialPresetApplied) updateContainer("Texas");
}
TexasLayers.setSkin(currentSkinId);
TexasLayers.setZoomScale(1);
setStatsHidden(false);
if (sidebarToggleButton) {
    sidebarToggleButton.setAttribute("aria-label", "Toggle menu");
    sidebarToggleButton.setAttribute("aria-controls", "sidebar");
}
if (sidebar) sidebar.setAttribute("aria-label", "Map controls");
window.addEventListener("txproj:pin-updated", (event) => {
    lastPinLocationState = TexasPlaceLabels.remember(event?.detail || null, lastPinLocationState);
    syncLearningPinnedContext();
    if (lockedPin) queueMicrotask(() => {
        if (!lockedPin) return;
        hoverInfo.html(buildInspectPanelHtml(pinInfo.html(),"",true));
        bindInspectClearButton();
    });
});
initControlSectionToggles();
TexasHelpTips.init(document);
const viewportObserver=new ResizeObserver(()=>viewportResize.notify());
viewportObserver.observe(mapContainer);
window.addEventListener("resize",()=>viewportResize.notify());
window.addEventListener("resize", syncSidebarForViewport);
syncSidebarForViewport();
syncMapZoomControls();
bindBackButtonExit();
})();
