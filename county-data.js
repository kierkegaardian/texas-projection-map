// @ts-check
/** Validate lazy county data before rendering, practice, or cache publication. */
var TexasCountyData = (() => {
    /** @typedef {{type:'Feature',properties:Record<string,unknown>,geometry:{type:'Polygon'|'MultiPolygon',coordinates:number[][][]|number[][][][]}}} CountyFeature */
    /** @typedef {{type:'FeatureCollection',features:CountyFeature[]}} CountyCollection */
    /** @param {unknown} value @returns {value is unknown[]} */
    function nonempty(value) { return Array.isArray(value) && value.length > 0; }
    /** @param {unknown} value @returns {boolean} */
    function ring(value) {
        return Array.isArray(value) && value.length >= 4 && value.every(point =>
            Array.isArray(point) && point.length >= 2 &&
            Number.isFinite(point[0]) && Number.isFinite(point[1]) &&
            Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90);
    }
    /** @param {unknown} value @returns {boolean} */
    function polygon(value) { return nonempty(value) && value.every(ring); }
    /** @param {unknown} value @returns {CountyCollection} */
    function read(value) {
        const data = /** @type {Partial<CountyCollection>|null} */ (value);
        if (data?.type !== 'FeatureCollection' || !nonempty(data.features)) {
            throw new Error('Invalid Texas county dataset.');
        }
        for (const feature of data.features) {
            const geometry = feature?.geometry;
            const valid = geometry?.type === 'Polygon' ? polygon(geometry.coordinates) :
                geometry?.type === 'MultiPolygon' && nonempty(geometry.coordinates) && geometry.coordinates.every(polygon);
            if (feature?.type !== 'Feature' || !valid ||
                typeof (feature.properties?.COUNTY || feature.properties?.name) !== 'string') {
                throw new Error('Invalid Texas county feature.');
            }
        }
        return /** @type {CountyCollection} */ (data);
    }
    /** A missing or invalid embedded snapshot must not prevent a fresh file load.
     * @param {unknown} value @returns {CountyCollection|null} */
    function embedded(value) {
        try { return read(value); }
        catch { return null; }
    }
    return {read, embedded};
})();
globalThis.TexasCountyData = TexasCountyData;
