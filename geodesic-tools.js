// geodesic-tools.js

/* global d3 */

window.TexasGeodesic = (function() {
    const state = {
        enabled: false,
        layer: null,
        readoutEl: null,
        project: null,
        /** @type {GeoStreamProjection|null} */
        mapProjection: null,
        points: [],
        samples: 72
    };

    function toRad(deg) {
        return deg * Math.PI / 180;
    }

    function toDeg(rad) {
        return rad * 180 / Math.PI;
    }

    function wrapDeltaLambda(delta) {
        let d = delta;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        return d;
    }

    function clampLatitudeRad(phi) {
        return Math.max(-Math.PI / 2 + 1e-6, Math.min(Math.PI / 2 - 1e-6, phi));
    }

    function haversineKm(a, b) {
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

    // Rhumb line distance and interpolation via isometric latitude (Mercator y).
    function isometricLatitude(phi) {
        const clamped = clampLatitudeRad(phi);
        return Math.log(Math.tan(Math.PI / 4 + clamped / 2));
    }

    function inverseIsometricLatitude(psi) {
        return 2 * Math.atan(Math.exp(psi)) - Math.PI / 2;
    }

    function rhumbDistanceKm(a, b) {
        const R = 6371;
        const lambda1 = toRad(a[0]);
        const phi1 = clampLatitudeRad(toRad(a[1]));
        const lambda2 = toRad(b[0]);
        const phi2 = clampLatitudeRad(toRad(b[1]));

        const dPhi = phi2 - phi1;
        const dLambdaRaw = lambda2 - lambda1;
        const dLambda = wrapDeltaLambda(dLambdaRaw);

        const psi1 = isometricLatitude(phi1);
        const psi2 = isometricLatitude(phi2);
        const dPsi = psi2 - psi1;

        const q = Math.abs(dPsi) > 1e-12 ? dPhi / dPsi : Math.cos(phi1);
        const delta = Math.sqrt(dPhi * dPhi + (q * dLambda) * (q * dLambda));
        return delta * R;
    }

    function rhumbInterpolate(a, b, t) {
        const lambda1 = toRad(a[0]);
        const phi1 = clampLatitudeRad(toRad(a[1]));
        const lambda2 = toRad(b[0]);
        const phi2 = clampLatitudeRad(toRad(b[1]));

        const dLambda = wrapDeltaLambda(lambda2 - lambda1);
        const psi1 = isometricLatitude(phi1);
        const psi2 = isometricLatitude(phi2);

        const lambda = lambda1 + dLambda * t;
        const psi = psi1 + (psi2 - psi1) * t;
        const phi = inverseIsometricLatitude(psi);

        return [toDeg(lambda), toDeg(phi)];
    }

    function formatCoord(lonLat) {
        if (!lonLat) return "n/a";
        const lon = lonLat[0];
        const lat = lonLat[1];
        return `lat ${lat.toFixed(2)}, lon ${lon.toFixed(2)}`;
    }

    function updateReadout() {
        if (!state.readoutEl) return;
        if (!state.enabled) {
            state.readoutEl.textContent = "";
            return;
        }
        if (state.points.length === 0) {
            state.readoutEl.innerHTML = "Click two points on the map to compare paths.";
            return;
        }
        if (state.points.length === 1) {
            state.readoutEl.innerHTML = `<strong>A</strong>: ${formatCoord(state.points[0])}<br>Click point B.`;
            return;
        }
        const a = state.points[0];
        const b = state.points[1];
        const greatKm = haversineKm(a, b);
        const rhumbKm = rhumbDistanceKm(a, b);
        const deltaKm = rhumbKm - greatKm;
        const kmToMi = 0.621371;
        state.readoutEl.innerHTML =
            `<strong>A</strong>: ${formatCoord(a)}<br>` +
            `<strong>B</strong>: ${formatCoord(b)}<br>` +
            `<strong>Great-circle</strong>: ${greatKm.toFixed(1)} km (${(greatKm * kmToMi).toFixed(1)} mi)<br>` +
            `<strong>Rhumb</strong>: ${rhumbKm.toFixed(1)} km (${(rhumbKm * kmToMi).toFixed(1)} mi)<br>` +
            `<strong>Delta</strong>: ${deltaKm.toFixed(1)} km`;
    }

    function projectLonLat(lonLat) {
        if (!lonLat || typeof state.project !== "function") return null;
        if (state.mapProjection) return TexasGeodesicGeometry.point(state.mapProjection, lonLat);
        const p = state.project(lonLat[0], lonLat[1]);
        if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return null;
        return p;
    }

    function buildLineXY(lonLatPoints) {
        const xy = [];
        for (const ll of lonLatPoints) {
            const p = projectLonLat(ll);
            if (!p) continue;
            xy.push(p);
        }
        return xy;
    }

    function updateOverlay() {
        if (!state.layer) return;
        state.layer.selectAll("*").remove();
        if (!state.enabled) return;
        if (state.points.length === 0) return;

        const pts = state.points.slice();
        const pointsXY = pts.map(projectLonLat).filter(Boolean);
        state.layer.selectAll("circle").data(pointsXY).join("circle")
            .attr("class", "geodesic-point")
            .attr("r", 4)
            .attr("cx", d => d[0])
            .attr("cy", d => d[1]);

        if (pts.length < 2) return;
        if (typeof d3 === "undefined" || typeof d3.geoInterpolate !== "function") return;

        const a = pts[0];
        const b = pts[1];
        const samples = Math.max(24, Math.min(240, state.samples || 72));
        const greatPoints = [];
        const interp = d3.geoInterpolate(a, b);
        for (let i = 0; i <= samples; i++) {
            const t = i / samples;
            greatPoints.push(interp(t));
        }

        const rhumbPoints = [];
        for (let i = 0; i <= samples; i++) {
            const t = i / samples;
            rhumbPoints.push(rhumbInterpolate(a, b, t));
        }

        const line = d3.line()
            .x(d => d[0])
            .y(d => d[1]);

        /** @param {WarpPoint[]} points */
        const route = points => {
            if (state.mapProjection) return TexasGeodesicGeometry.path(state.mapProjection, points);
            const xy = buildLineXY(points);
            return xy.length >= 2 ? line(xy) : null;
        };
        const greatPath = route(greatPoints), rhumbPath = route(rhumbPoints);
        if (greatPath) state.layer.append("path").attr("class", "geodesic-line great").attr("d", greatPath);
        if (rhumbPath) state.layer.append("path").attr("class", "geodesic-line rhumb").attr("d", rhumbPath);
    }

    function setEnabled(enabled) {
        state.enabled = !!enabled;
        if (!state.enabled) state.points = [];
        updateReadout();
        updateOverlay();
    }

    function isEnabled() {
        return !!state.enabled;
    }

    function clear() {
        state.points = [];
        updateReadout();
        updateOverlay();
    }

    /** @param {((lon:number,lat:number)=>WarpPoint|null)|null} fn
     * @param {GeoStreamProjection|null} [mapProjection] */
    function setProjector(fn, mapProjection = null) {
        state.project = typeof fn === "function" ? fn : null;
        state.mapProjection = mapProjection;
        updateOverlay();
    }

    function handleMapClick(ctx) {
        if (!state.enabled) return false;
        const ll = ctx && ctx.worldLonLat ? ctx.worldLonLat : null;
        if (!ll) return false;

        if (state.points.length >= 2) state.points = [];
        state.points.push(ll);
        if (state.points.length > 2) state.points = state.points.slice(0, 2);
        updateReadout();
        updateOverlay();
        return true;
    }

    function init(options) {
        state.layer = options.layer || null;
        state.readoutEl = options.readoutEl || null;
        const toggleEl = options.toggleEl || null;
        const clearButton = options.clearButton || null;
        if (toggleEl) toggleEl.addEventListener("change", (e) => setEnabled(!!e.target.checked));
        if (clearButton) clearButton.addEventListener("click", () => clear());
        updateReadout();
        updateOverlay();
    }

    return {
        init,
        setEnabled,
        isEnabled,
        clear,
        setProjector,
        handleMapClick
    };
})();
