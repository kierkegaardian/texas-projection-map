// warp-utils.js

/* global */

globalThis.TexasWarpUtils = (function() {
    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function squareToDisk(u, v) {
        if (u === 0 && v === 0) return [0, 0];
        const uAbs = Math.abs(u);
        const vAbs = Math.abs(v);
        let r, theta;
        if (uAbs > vAbs) {
            r = u;
            theta = (Math.PI / 4) * (v / u);
        } else {
            r = v;
            theta = (Math.PI / 2) - (Math.PI / 4) * (u / v);
        }
        return [r * Math.cos(theta), r * Math.sin(theta)];
    }

    function resamplePolygon(points, count) {
        if (!points || points.length < 2 || count < 3) return points || [];
        const ring = points.slice();
        const first = ring[0];
        const last = ring[ring.length - 1];
        if (first[0] !== last[0] || first[1] !== last[1]) ring.push(first);
        const distances = [0];
        let total = 0;
        for (let i = 1; i < ring.length; i++) {
            const dx = ring[i][0] - ring[i - 1][0];
            const dy = ring[i][1] - ring[i - 1][1];
            total += Math.hypot(dx, dy);
            distances.push(total);
        }
        if (total === 0) return ring.slice(0, count);
        const step = total / count;
        const resampled = [];
        let seg = 0;
        for (let i = 0; i < count; i++) {
            const target = i * step;
            while (seg < distances.length - 2 && distances[seg + 1] < target) seg++;
            const segLen = distances[seg + 1] - distances[seg];
            const t = segLen === 0 ? 0 : (target - distances[seg]) / segLen;
            const x = ring[seg][0] + (ring[seg + 1][0] - ring[seg][0]) * t;
            const y = ring[seg][1] + (ring[seg + 1][1] - ring[seg][1]) * t;
            resampled.push([x, y]);
        }
        return resampled;
    }

    function meanValueWeights(point, polygon) {
        const n = polygon.length;
        const weights = new Array(n).fill(0);
        const px = point[0];
        const py = point[1];
        const vectors = [];
        const lengths = [];
        for (let i = 0; i < n; i++) {
            const vx = polygon[i][0] - px;
            const vy = polygon[i][1] - py;
            const len = Math.hypot(vx, vy);
            if (len < 1e-8) {
                weights[i] = 1;
                return weights;
            }
            vectors.push([vx, vy]);
            lengths.push(len);
        }
        const tanHalf = new Array(n).fill(0);
        for (let i = 0; i < n; i++) {
            const v1 = vectors[i];
            const v2 = vectors[(i + 1) % n];
            const crossVal = v1[0] * v2[1] - v1[1] * v2[0];
            const dotVal = v1[0] * v2[0] + v1[1] * v2[1];
            const angle = Math.atan2(crossVal, dotVal);
            tanHalf[i] = Math.tan(angle / 2);
        }
        let sum = 0;
        for (let i = 0; i < n; i++) {
            const prev = (i - 1 + n) % n;
            const w = (tanHalf[prev] + tanHalf[i]) / lengths[i];
            weights[i] = w;
            sum += w;
        }
        if (sum === 0) return weights;
        for (let i = 0; i < n; i++) weights[i] /= sum;
        return weights;
    }

    function lonLatToVector(lon, lat) {
        const lambda = lon * Math.PI / 180;
        const phi = lat * Math.PI / 180;
        const cosPhi = Math.cos(phi);
        return [cosPhi * Math.cos(lambda), cosPhi * Math.sin(lambda), Math.sin(phi)];
    }

    function vectorToLonLat(vec) {
        const [x, y, z] = vec;
        const lon = Math.atan2(y, x) * 180 / Math.PI;
        const lat = Math.asin(clamp(z, -1, 1)) * 180 / Math.PI;
        return [lon, lat];
    }

    function cross3(a, b) {
        return [
            a[1] * b[2] - a[2] * b[1],
            a[2] * b[0] - a[0] * b[2],
            a[0] * b[1] - a[1] * b[0]
        ];
    }

    function dot3(a, b) {
        return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    }

    function norm3(v) {
        return Math.sqrt(dot3(v, v));
    }

    function rotateVector(vec, axis, angle) {
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        const dot = dot3(axis, vec);
        const cross = cross3(axis, vec);
        return [
            vec[0] * cosA + cross[0] * sinA + axis[0] * dot * (1 - cosA),
            vec[1] * cosA + cross[1] * sinA + axis[1] * dot * (1 - cosA),
            vec[2] * cosA + cross[2] * sinA + axis[2] * dot * (1 - cosA)
        ];
    }

    function cross2(a, b) {
        return a[0] * b[1] - a[1] * b[0];
    }

    return {
        clamp,
        squareToDisk,
        resamplePolygon,
        meanValueWeights,
        lonLatToVector,
        vectorToLonLat,
        cross3,
        dot3,
        norm3,
        rotateVector,
        cross2
    };
})();
