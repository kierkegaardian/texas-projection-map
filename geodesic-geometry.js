// @ts-check
/** Use the flat map's projection stream so routes share its seam/horizon clipping. */
var TexasGeodesicGeometry = (() => {
    /** @param {GeoStreamProjection} projection @param {WarpPoint} coords
     * @returns {WarpPoint|null} */
    function point(projection, coords) {
        /** @type {WarpPoint|null} */
        let visible = null;
        projection.stream({
            point(x,y) { if (Number.isFinite(x) && Number.isFinite(y)) visible = [x,y]; },
            lineStart() {}, lineEnd() {}, polygonStart() {}, polygonEnd() {}
        }).point(...coords);
        return visible;
    }
    /** @param {GeoStreamProjection} projection @param {WarpPoint[]} coordinates
     * @returns {string|null} */
    function path(projection, coordinates) {
        return coordinates.length < 2 ? null : d3.geoPath().projection(projection)({type:'LineString',coordinates});
    }
    return {point,path};
})();
globalThis.TexasGeodesicGeometry = TexasGeodesicGeometry;
