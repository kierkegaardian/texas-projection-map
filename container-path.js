// @ts-check

/** Emit the polygon outline and its unrounded bounds in one projected traversal. */
var TexasContainerPath = (() => {
    /** @param {GeoProjection} projection @param {ContainerFeature} feature */
    function build(projection, feature) {
        if (!['Polygon', 'MultiPolygon'].includes(feature.geometry.type)) {
            throw new Error('Container paths require polygon geometry.');
        }
        // geoPath's SVG string sink uses three decimal places by default.
        const buffer = d3.pathRound(3);
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        /** @param {number} x @param {number} y */
        function point(x, y) {
            x0 = Math.min(x0, x); y0 = Math.min(y0, y);
            x1 = Math.max(x1, x); y1 = Math.max(y1, y);
        }
        /** @type {GeoPolygonPathContext} */
        const context = {
            moveTo(x, y) { point(x, y); buffer.moveTo(x, y); },
            lineTo(x, y) { point(x, y); buffer.lineTo(x, y); },
            closePath() { buffer.closePath(); }
        };
        d3.geoPath().projection(projection).context(context)(feature);
        return { path: String(buffer) || null, bounds: { x0, y0, x1, y1 } };
    }
    return { build };
})();
globalThis.TexasContainerPath = TexasContainerPath;
