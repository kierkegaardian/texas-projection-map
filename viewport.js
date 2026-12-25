// @ts-check

var TexasViewport = (() => {
    /** @typedef {{x: number, y: number, k: number, width: number, height: number}} Viewport */
    /**
     * Include an edge margin so partially visible markers are retained.
     * @param {{x: number, y: number}} point
     * @param {Viewport | null | undefined} viewport
     * @param {number} [margin]
     */
    function contains(point, viewport, margin = 8) {
        if (!viewport) return true;
        const x = point.x * viewport.k + viewport.x;
        const y = point.y * viewport.k + viewport.y;
        return x >= -margin && y >= -margin &&
            x <= viewport.width + margin && y <= viewport.height + margin;
    }
    return { contains };
})();
window.TexasViewport = TexasViewport;
