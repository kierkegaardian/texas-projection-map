// raster-layer.js

/* global */

window.TexasRaster = (function() {
    const state = {
        layer: null,
        worldData: null,
        satelliteSrc: null,
        topoSrc: null,
        fo: null,
        canvas: null,
        ctx: null,

        satelliteImg: null,
        satelliteReady: false,
        satelliteLoading: false,
        satelliteToken: 0,

        topoImg: null,
        topoReady: false,
        topoLoading: false,
        topoToken: 0,

        renderPending: false,
        lastRequest: null,
        maxDimension: 1400,
        gridStep: 5,
        lastRenderCacheKey: "",
        lastRenderImageKind: "",
        lastRenderBounds: null,
        lastInteractionMode: "",
        lastDebugSignature: ""
    };

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function init(options) {
        state.layer = options.layer;
        state.worldData = options.worldData;
        state.satelliteSrc = options.satelliteSrc;
        state.topoSrc = options.topoSrc;

        if (state.layer) {
            state.fo = state.layer.append("foreignObject")
                .attr("class", "raster-fo")
                .style("display", "none")
                .style("pointer-events", "none");

            state.canvas = state.fo.append("xhtml:canvas")
                .attr("class", "raster-canvas")
                .node();

            state.ctx = state.canvas.getContext("2d");
            state.canvas.style.width = "100%";
            state.canvas.style.height = "100%";
            state.canvas.style.display = "block";
        }

    }

    function setQuality(options = {}) {
        if (Number.isFinite(options.maxDimension)) {
            state.maxDimension = clamp(Math.round(options.maxDimension), 480, 2200);
        }
        if (Number.isFinite(options.gridStep)) {
            state.gridStep = clamp(Math.round(options.gridStep), 2, 36);
        }
        if (state.lastRequest) scheduleRender();
    }

    function emitDebug(request, sourceKind, renderW, renderH, interactionMode, action, extra = {}) {
        if (!window.TexasPerfDebug || !window.TexasPerfDebug.isEnabled || !window.TexasPerfDebug.isEnabled()) return;
        const signature = [
            sourceKind,
            renderW,
            renderH,
            request.options.gridStep || state.gridStep,
            interactionMode,
            action,
            extra.triangleCount || 0,
            extra.cellCount || 0
        ].join("|");
        if (signature === state.lastDebugSignature) return;
        state.lastDebugSignature = signature;
        const payload = {
            sourceKind,
            action,
            renderWidth: renderW,
            renderHeight: renderH,
            renderSize: renderW && renderH ? `${renderW}x${renderH}` : "-",
            gridStep: request.options.gridStep || state.gridStep,
            interactionMode,
            ...extra
        };
        window.__txRasterDebug = payload;
        if (window.TexasPerfDebug && typeof window.TexasPerfDebug.updateSection === "function") {
            window.TexasPerfDebug.updateSection("cpu", payload);
        }
        console.info(`TexasRaster ${JSON.stringify(payload)}`);
    }

    function loadImage(kind) {
        const isSatellite = kind === "satellite";
        const src = isSatellite ? state.satelliteSrc : state.topoSrc;
        if (!src) return;

        const imgKey = isSatellite ? "satelliteImg" : "topoImg";
        const readyKey = isSatellite ? "satelliteReady" : "topoReady";
        const loadingKey = isSatellite ? "satelliteLoading" : "topoLoading";
        const tokenKey = isSatellite ? "satelliteToken" : "topoToken";

        const img = new Image();
        const token = ++state[tokenKey];
        state[loadingKey] = true;
        img.crossOrigin = "anonymous";

        img.onload = () => {
            if (token !== state[tokenKey]) return;
            state[imgKey] = img;
            state[readyKey] = true;
            state[loadingKey] = false;
            if (state.lastRequest) scheduleRender();
        };

        img.onerror = () => {
            if (token !== state[tokenKey]) return;
            state[readyKey] = false;
            state[loadingKey] = false;
        };

        img.src = src;
    }

    function ensureImage(kind) {
        if (kind === "satellite") {
            if (state.satelliteReady || state.satelliteLoading) return;
            loadImage("satellite");
            return;
        }

        if (kind === "topo") {
            if (state.topoReady || state.topoLoading) return;
            loadImage("topo");
        }
    }

    function scheduleRender() {
        if (state.renderPending) return;
        state.renderPending = true;
        requestAnimationFrame(() => {
            state.renderPending = false;
            if (state.lastRequest) render(state.lastRequest);
        });
    }

    function update(path, mode, options = {}) {
        state.lastRequest = { path, mode, options };
        scheduleRender();
    }

    function render(request) {
        if (!state.fo || !state.canvas || !state.ctx) return;

        if (!request) {
            state.fo.style("display", "none");
            emitDebug({ options: {} }, "none", 0, 0, "normal", "hidden", { reason: "no-request" });
            return;
        }

        const sourceKind = request.mode === "satellite" ? "satellite"
            : request.mode === "topo2d" ? "topo"
                : null;

        if (!sourceKind) {
            state.fo.style("display", "none");
            emitDebug(request, "none", 0, 0, "normal", "hidden", { reason: "mode-none" });
            return;
        }

        if (sourceKind === "satellite" && (!state.satelliteReady || !state.satelliteImg)) {
            ensureImage("satellite");
            state.fo.style("display", "none");
            emitDebug(request, sourceKind, 0, 0, "normal", "waiting-image", { reason: "satellite-loading" });
            return;
        }

        if (sourceKind === "topo" && (!state.topoReady || !state.topoImg)) {
            ensureImage("topo");
            state.fo.style("display", "none");
            emitDebug(request, sourceKind, 0, 0, "normal", "waiting-image", { reason: "topo-loading" });
            return;
        }

        const img = sourceKind === "satellite" ? state.satelliteImg : state.topoImg;
        if (!img) {
            state.fo.style("display", "none");
            emitDebug(request, sourceKind, 0, 0, "normal", "waiting-image", { reason: "image-missing" });
            return;
        }

        const path = request.path;
        if (!path || !state.worldData) {
            emitDebug(request, sourceKind, 0, 0, "normal", "waiting-path", { reason: "path-missing" });
            return;
        }

        const bounds = path.bounds(state.worldData);
        const x0 = bounds[0][0];
        const y0 = bounds[0][1];
        const width = bounds[1][0] - x0;
        const height = bounds[1][1] - y0;
        if (width <= 0 || height <= 0) return;

        const requestedMaxDimension = Number.isFinite(request.options.maxDimension)
            ? clamp(Math.round(request.options.maxDimension), 360, state.maxDimension)
            : state.maxDimension;
        const scale = Math.min(1, requestedMaxDimension / Math.max(width, height));
        const renderW = Math.max(1, Math.round(width * scale));
        const renderH = Math.max(1, Math.round(height * scale));
        const interactionMode = request.options && typeof request.options.interactionMode === "string"
            ? request.options.interactionMode
            : "normal";
        const cacheKey = request.options && typeof request.options.cacheKey === "string"
            ? `${request.options.cacheKey}|cpu|${sourceKind}|${renderW}|${renderH}|${request.options.gridStep || state.gridStep}|${interactionMode}`
            : "";

        state.fo
            .attr("x", x0)
            .attr("y", y0)
            .attr("width", width)
            .attr("height", height)
            .style("display", "block");

        state.canvas.width = renderW;
        state.canvas.height = renderH;
        state.canvas.style.width = `${width}px`;
        state.canvas.style.height = `${height}px`;

        if (
            cacheKey &&
            state.lastRenderCacheKey === cacheKey &&
            state.lastRenderImageKind === sourceKind &&
            state.lastRenderBounds &&
            state.lastRenderBounds.x0 === x0 &&
            state.lastRenderBounds.y0 === y0 &&
            state.lastRenderBounds.width === width &&
            state.lastRenderBounds.height === height
        ) {
            emitDebug(request, sourceKind, renderW, renderH, interactionMode, "cache-hit");
            return;
        }

        state.ctx.setTransform(1, 0, 0, 1, 0, 0);
        state.ctx.clearRect(0, 0, renderW, renderH);
        state.ctx.imageSmoothingEnabled = true;

        const project = request.options.project;
        if (typeof project !== "function") {
            emitDebug(request, sourceKind, renderW, renderH, interactionMode, "waiting-projector", { reason: "project-missing" });
            return;
        }

        const warpStats = renderWarped(img, { x0, y0, width, height, scale }, project, request.options.gridStep);
        state.lastRenderCacheKey = cacheKey;
        state.lastRenderImageKind = sourceKind;
        state.lastRenderBounds = { x0, y0, width, height };
        state.lastInteractionMode = interactionMode;
        emitDebug(request, sourceKind, renderW, renderH, interactionMode, "draw", warpStats);
    }

    function renderWarped(img, bounds, project, gridStep) {
        if (!img) return;

        const ctx = state.ctx;
        const imgW = img.naturalWidth || img.width;
        const imgH = img.naturalHeight || img.height;
        const step = Math.max(2, Math.min(30, gridStep || state.gridStep));
        let cellCount = 0;
        let triangleCount = 0;

        for (let lat = 90; lat > -90; lat -= step) {
            const lat0 = lat;
            const lat1 = Math.max(-90, lat - step);

            for (let lon = -180; lon < 180; lon += step) {
                const lon0 = lon;
                const lon1 = Math.min(180, lon + step);

                const p00 = project(lon0, lat0);
                const p10 = project(lon1, lat0);
                const p11 = project(lon1, lat1);
                const p01 = project(lon0, lat1);
                if (!p00 || !p10 || !p11 || !p01) continue;

                const dx0 = (p00[0] - bounds.x0) * bounds.scale;
                const dy0 = (p00[1] - bounds.y0) * bounds.scale;
                const dx1 = (p10[0] - bounds.x0) * bounds.scale;
                const dy1 = (p10[1] - bounds.y0) * bounds.scale;
                const dx2 = (p11[0] - bounds.x0) * bounds.scale;
                const dy2 = (p11[1] - bounds.y0) * bounds.scale;
                const dx3 = (p01[0] - bounds.x0) * bounds.scale;
                const dy3 = (p01[1] - bounds.y0) * bounds.scale;
                if (![dx0, dy0, dx1, dy1, dx2, dy2, dx3, dy3].every(Number.isFinite)) continue;

                const minX = Math.min(dx0, dx1, dx2, dx3);
                const maxX = Math.max(dx0, dx1, dx2, dx3);
                const minY = Math.min(dy0, dy1, dy2, dy3);
                const maxY = Math.max(dy0, dy1, dy2, dy3);
                if (maxX - minX > bounds.width * bounds.scale * 0.65 || maxY - minY > bounds.height * bounds.scale * 0.65) continue;

                const sx0 = ((lon0 + 180) / 360) * imgW;
                const sx1 = ((lon1 + 180) / 360) * imgW;
                const sy0 = ((90 - lat0) / 180) * imgH;
                const sy1 = ((90 - lat1) / 180) * imgH;

                drawTriangle(ctx, img, [sx0, sy0, sx1, sy0, sx1, sy1], [dx0, dy0, dx1, dy1, dx2, dy2]);
                drawTriangle(ctx, img, [sx0, sy0, sx1, sy1, sx0, sy1], [dx0, dy0, dx2, dy2, dx3, dy3]);
                cellCount += 1;
                triangleCount += 2;
            }
        }

        return {
            cellCount,
            triangleCount
        };
    }

    function drawTriangle(ctx, img, src, dst) {
        const [sx0, sy0, sx1, sy1, sx2, sy2] = src;
        const [dx0, dy0, dx1, dy1, dx2, dy2] = dst;

        const denom = sx0 * (sy1 - sy2) + sx1 * (sy2 - sy0) + sx2 * (sy0 - sy1);
        if (!Number.isFinite(denom) || Math.abs(denom) < 1e-6) return;

        const a = (dx0 * (sy1 - sy2) + dx1 * (sy2 - sy0) + dx2 * (sy0 - sy1)) / denom;
        const b = (dy0 * (sy1 - sy2) + dy1 * (sy2 - sy0) + dy2 * (sy0 - sy1)) / denom;
        const c = (dx0 * (sx2 - sx1) + dx1 * (sx0 - sx2) + dx2 * (sx1 - sx0)) / denom;
        const d = (dy0 * (sx2 - sx1) + dy1 * (sx0 - sx2) + dy2 * (sx1 - sx0)) / denom;
        const e = (dx0 * (sx1 * sy2 - sx2 * sy1) + dx1 * (sx2 * sy0 - sx0 * sy2) + dx2 * (sx0 * sy1 - sx1 * sy0)) / denom;
        const f = (dy0 * (sx1 * sy2 - sx2 * sy1) + dy1 * (sx2 * sy0 - sx0 * sy2) + dy2 * (sx0 * sy1 - sx1 * sy0)) / denom;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(dx0, dy0);
        ctx.lineTo(dx1, dy1);
        ctx.lineTo(dx2, dy2);
        ctx.closePath();
        ctx.clip();
        ctx.setTransform(a, b, c, d, e, f);
        ctx.drawImage(img, 0, 0);
        ctx.restore();
    }

    return {
        init,
        update,
        setQuality
    };
})();
