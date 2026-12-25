// @ts-check

/** Mean-value mapping with reusable scratch buffers; one allocation per mesh. */
var TexasWarpMesh = (() => {
    /** @param {WarpPoint[]} source @param {WarpPoint[]} destination */
    function create(source, destination) {
        const count = source.length;
        const lengths = new Float64Array(count);
        const vx = new Float64Array(count);
        const vy = new Float64Array(count);
        const halfAngles = new Float64Array(count);

        /** @param {number} x @param {number} y @returns {WarpPoint} */
        return (x, y) => {
            for (let i = 0; i < count; ++i) {
                vx[i] = source[i][0] - x;
                vy[i] = source[i][1] - y;
                lengths[i] = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
                if (lengths[i] < 1e-8) return [destination[i][0], destination[i][1]];
            }
            for (let i = 0; i < count; ++i) {
                const j = (i + 1) % count;
                const cross = vx[i] * vy[j] - vx[j] * vy[i];
                const dot = vx[i] * vx[j] + vy[i] * vy[j];
                const denominator = lengths[i] * lengths[j] + dot;
                // tan(theta/2) = sin(theta)/(1+cos(theta)). Near a straight
                // angle retain the original formula to avoid cancellation.
                halfAngles[i] = Math.abs(denominator) > 1e-10
                    ? cross / denominator : Math.tan(Math.atan2(cross, dot) / 2);
            }
            let sum = 0, wx = 0, wy = 0;
            for (let i = 0; i < count; ++i) {
                const weight = (halfAngles[(i + count - 1) % count] + halfAngles[i]) / lengths[i];
                sum += weight;
                wx += weight * destination[i][0];
                wy += weight * destination[i][1];
            }
            return sum === 0 ? [wx, wy] : [wx / sum, wy / sum];
        };
    }
    return { create };
})();
globalThis.TexasWarpMesh = TexasWarpMesh;
