// @ts-check
// view-modes.js

/* global */

var TexasViewModes = (function() {
    const state = {
        mapContainer: /** @type {HTMLElement|null} */ (null),
        noticeEl: /** @type {HTMLElement|null} */ (null),
        disposeWatch: /** @type {(()=>void)|null} */ (null),
        disposeLayout: /** @type {(()=>void)|null} */ (null),
        panel: /** @type {ReturnType<typeof TexasMapPanels.create>|null} */ (null),
        mode: "warped",
        containerName: "Texas",
        weatherEnabled: false,
        weatherProvider: "auto",
        loadingLabels: new Map(/** @type {[string,string][]} */ ([])),
        gpuFallbackReason: "",
        lessonHtml: "",
        lessonTitle: "Lesson",
        lessonRequirements: /** @type {LessonSetupPreset} */ ({})
    };

    /** @type {Record<string,string>} */
    const viewLabels = {
        warped: "the warped map",
        flat: "World Map",
        compare: "Compare Maps",
        satellite: "Satellite",
        topo2d: "Topography 2D",
        topo3d: "Topography 3D"
    };

    /** @param {unknown} value */
    function escapeHtml(value) {
        return String(value || "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    /** @param {{mapContainer:HTMLElement|null,noticeEl:HTMLElement|null}} options */
    function init(options) {
        state.disposeWatch?.();
        state.disposeLayout?.();
        state.panel?.dispose();
        state.panel = options.noticeEl ? TexasMapPanels.create({host:options.noticeEl,label:"Map notes"}) : null;
        state.disposeWatch = options.noticeEl ? TexasLessonSetup.watch(document, updateNotice) : null;
        state.disposeLayout = options.mapContainer && options.noticeEl && typeof ResizeObserver !== "undefined"
            ? TexasLessonSetup.layout(options.mapContainer,options.noticeEl) : null;
        state.mapContainer = options.mapContainer;
        state.noticeEl = options.noticeEl;
        if (state.mapContainer) state.mapContainer.dataset.viewMode = state.mode;
        if (document.body) document.body.dataset.viewMode = state.mode;
        updateNotice();
    }

    /** @param {string} mode */
    function setMode(mode) {
        state.mode = mode;
        if (state.mapContainer) state.mapContainer.dataset.viewMode = mode;
        if (document.body) document.body.dataset.viewMode = mode;
        updateNotice();
    }

    /** @param {string} name */
    function setContainerName(name) {
        state.containerName = String(name || "").trim() || "the selected container";
        updateNotice();
    }

    /** @param {boolean} enabled */
    function setWeatherEnabled(enabled) {
        state.weatherEnabled = !!enabled;
        updateNotice();
    }

    /** @param {string} provider */
    function setWeatherProvider(provider) {
        state.weatherProvider = provider || "auto";
        updateNotice();
    }

    /** @param {string} key @param {boolean} loading @param {string} [label] */
    function setLoading(key, loading, label) {
        const safeKey = key || "data";
        if (loading) state.loadingLabels.set(safeKey, label || "Loading data");
        else state.loadingLabels.delete(safeKey);
        updateNotice();
    }

    /** @param {boolean} active @param {string} [reason] */
    function setGpuFallback(active, reason = "") {
        state.gpuFallbackReason = active ? (reason || "WebGL unavailable") : "";
        updateNotice();
    }

    /** @param {string} html @param {LessonSetupPreset} [requirements] */
    function setLessonNotice(html, requirements = {}) {
        state.lessonHtml = html || "";
        const template = document.createElement('template');
        template.innerHTML = state.lessonHtml;
        state.lessonTitle = template.content.querySelector('.notice-body strong')?.textContent || "Lesson";
        state.lessonRequirements = { ...requirements };
        updateNotice();
    }

    function getModeMessage() {
        const containerName = escapeHtml(state.containerName);
        if (state.mode === "compare") {
            return `Compare mode: base projection (left) vs ${containerName} warp (right). Drag the orange handle.`;
        }
        if (state.mode === "satellite") {
            return `Satellite view drapes NASA Blue Marble imagery over the ${containerName} warp.`;
        }
        if (state.mode === "topo2d") {
            return `2D topography drapes a global relief texture over the ${containerName} warp (<a href="https://earthobservatory.nasa.gov/features/BlueMarble/page3.php" target="_blank" rel="noopener noreferrer">Earth Observatory</a>).`;
        }
        if (state.mode === "topo3d") {
            return "3D topography shows an unwarped global terrain surface; the selected container shape is not applied. It uses a GEBCO heightmap (via <a href=\"https://sbcode.net/topoearth/gebco-heightmap-5400x2700/\" target=\"_blank\" rel=\"noopener noreferrer\">sbcode.net</a>) and NASA Blue Marble imagery (<a href=\"https://earthobservatory.nasa.gov/features/BlueMarble/page3.php\" target=\"_blank\" rel=\"noopener noreferrer\">Earth Observatory</a>).";
        }
        return "";
    }

    function getLessonMismatchHtml() {
        if (!state.lessonHtml) return "";
        const expectedContainer = String(state.lessonRequirements.containerName || "").trim();
        const expectedMode = String(state.lessonRequirements.viewMode || "").trim();
        const containerMismatch = !!expectedContainer && expectedContainer !== state.containerName;
        const modeMismatch = !!expectedMode && expectedMode !== state.mode;
        const changes = TexasLessonSetup.differences(state.lessonRequirements, document);
        if (containerMismatch) changes.unshift("Container");
        if (modeMismatch) changes.unshift("View mode");
        if (!changes.length) return "";

        const expectedParts = [];
        if (expectedContainer) expectedParts.push(escapeHtml(expectedContainer));
        if (expectedMode) {
            const modeLabel = viewLabels[expectedMode] || expectedMode;
            expectedParts.push(`${expectedContainer ? "in " : ""}${escapeHtml(modeLabel)}`);
        }
        return `<div class="notice-source notice-warning" role="status">Map setup changed: this lesson expects ${expectedParts.join(" ") || "its saved map preset"}. Changed: ${changes.map(escapeHtml).join(", ")}. Use “Return to lesson setup” to restore it. You can keep exploring.</div>`;
    }

    function updateNotice() {
        if (!state.noticeEl) return;
        const parts = [];
        const modeMessage = getModeMessage();
        if (modeMessage) parts.push(modeMessage);
        if (state.weatherEnabled) {
            let providerLabel = "NOAA (US) + Open-Meteo";
            if (state.weatherProvider === "noaa") providerLabel = "NOAA only (US)";
            if (state.weatherProvider === "open-meteo") providerLabel = "Open-Meteo";
            const weatherNote = state.mode === "topo3d"
                ? `Live weather: ${providerLabel}. Switch to a 2D map to inspect or pin a place.`
                : `Live weather: ${providerLabel}.`;
            parts.push(weatherNote);
        }
        if (state.loadingLabels.size) {
            const loadingText = Array.from(state.loadingLabels.values()).join(" • ");
            parts.push(`${loadingText}...`);
        }
        if (state.gpuFallbackReason) {
            parts.push(`GPU raster unavailable (${state.gpuFallbackReason}); using slower Canvas fallback.`);
        }
        const systemHtml = parts.length ? `<div class="notice-system"><div class="notice-title">Map Notes</div><div class="notice-body">${parts.join(" ")}</div></div>` : "";
        const mismatch = getLessonMismatchHtml();
        const lessonHtml = state.lessonHtml ? `<div class="notice-lesson">${state.lessonHtml}${mismatch}</div>` : "";
        const message = `${lessonHtml}${systemHtml}`;
        const status = mismatch ? " · Map setup changed" : state.loadingLabels.size ? " · Loading" : "";
        state.panel?.setLabel(`${state.lessonHtml ? state.lessonTitle : "Map notes"}${status}`,!!mismatch);
        state.panel?.setContent(message);
        const display = message ? "flex" : "none";
        if (state.noticeEl.style.display !== display) state.noticeEl.style.display = display;
    }

    return {
        init,
        setMode,
        setContainerName,
        setWeatherEnabled,
        setWeatherProvider,
        setLoading,
        setGpuFallback,
        setLessonNotice
    };
})();
globalThis.TexasViewModes = TexasViewModes;
