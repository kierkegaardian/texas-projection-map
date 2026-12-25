// @ts-check

/* global TexasWarpUtils */

var TexasWarpGeometry = (function() {
    const WARP_VERTEX_CAP = 512;
    const CLIP_VERTEX_CAP = 96;

    /** @param {WarpPoint} point */
    function isPoint(point) {
        return Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]);
    }

    /** @param {WarpPoint[]|null} points @returns {WarpPoint[]} */
    function openRing(points) {
        const ring = (points || []).filter(isPoint).map(/** @returns {WarpPoint} */ point => [point[0], point[1]]);
        if (ring.length < 3) return [];
        const first = ring[0];
        const last = ring[ring.length - 1];
        if (first[0] === last[0] && first[1] === last[1]) ring.pop();
        return ring.length >= 3 ? ring : [];
    }

    /** @param {WarpPoint[]|null} points @param {number} maxPoints */
    function boundedRing(points, maxPoints) {
        const ring = openRing(points);
        if (ring.length <= maxPoints) return ring;
        return TexasWarpUtils.resamplePolygon(ring, maxPoints);
    }

    /** @param {WarpPoint[]} ring */
    function buildEdges(ring) {
        const edges = new Float64Array(ring.length * 4);
        for (let i = 0; i < ring.length; i++) {
            const a = ring[i];
            const b = ring[(i + 1) % ring.length];
            const offset = i * 4;
            edges[offset] = a[0];
            edges[offset + 1] = a[1];
            edges[offset + 2] = b[0];
            edges[offset + 3] = b[1];
        }
        return edges;
    }

    return {
        WARP_VERTEX_CAP,
        CLIP_VERTEX_CAP,
        boundedRing,
        buildEdges
    };
})();
globalThis.TexasWarpGeometry = TexasWarpGeometry;
