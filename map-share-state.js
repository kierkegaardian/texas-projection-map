// @ts-check

/** @typedef {{v:1,containerName:string,viewMode:string,baseProjection:string,warpStrength:number,radialExponent:number,warpMode:string,meshSegments:number,poleLat:number,poleLon:number,poleSpin:number,showGhost:boolean,showGrid:boolean,heatmap:boolean,choropleth:string,toggles:{rivers:boolean,lakes:boolean,roads:boolean,cities:boolean,peaks:boolean,txCounties:boolean},theme:string,skin:string,showBorder:boolean,clip:boolean,compareSplit:number}} SharedMapState */

var TexasMapShareState = (() => {
    const VIEWS = new Set(['warped','flat','compare','satellite','topo2d','topo3d']);
    const PROJECTIONS = new Set(['mercator','equirectangular','equal-area','azimuthal','orthographic']);
    /** @param {unknown} value @returns {value is Record<string,unknown>} */
    const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
    /** @param {unknown} value @param {number} min @param {number} max */
    const numberIn = (value,min,max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
    /** @param {unknown} value @returns {value is SharedMapState} */
    function valid(value) {
        if (!record(value) || !record(value.toggles)) return false;
        const toggles = value.toggles;
        return value.v === 1 && typeof value.containerName === 'string' && value.containerName.length <= 100 && !!value.containerName &&
            typeof value.viewMode === 'string' && VIEWS.has(value.viewMode) &&
            typeof value.baseProjection === 'string' && PROJECTIONS.has(value.baseProjection) &&
            numberIn(value.warpStrength,0,1) && numberIn(value.radialExponent,.5,2) &&
            (value.warpMode === 'radial' || value.warpMode === 'mesh') &&
            numberIn(value.meshSegments,24,256) && numberIn(value.poleLat,-90,90) &&
            numberIn(value.poleLon,-180,180) && numberIn(value.poleSpin,-180,180) &&
            ['showGhost','showGrid','heatmap','showBorder','clip'].every(key => typeof value[key] === 'boolean') &&
            ['rivers','lakes','roads','cities','peaks','txCounties'].every(key => typeof toggles[key] === 'boolean') &&
            typeof value.choropleth === 'string' && value.choropleth.length <= 40 &&
            typeof value.theme === 'string' && value.theme.length <= 40 &&
            typeof value.skin === 'string' && value.skin.length <= 40 &&
            numberIn(value.compareSplit,.12,.88);
    }

    /** @param {Document} doc @param {string} containerName @param {number} compareSplit @returns {SharedMapState} */
    function capture(doc,containerName,compareSplit) {
        /** @param {string} id */ const field = id => /** @type {HTMLInputElement|HTMLSelectElement} */ (doc.getElementById(id)).value;
        /** @param {string} id */ const checked = id => /** @type {HTMLInputElement} */ (doc.getElementById(id)).checked;
        const state = {
            v:/** @type {const} */ (1),containerName,viewMode:field('view-mode'),baseProjection:field('projection-select'),
            warpStrength:Number(field('warp-strength')),radialExponent:Number(field('radial-exponent')),
            warpMode:field('warp-mode'),meshSegments:Number(field('mesh-segments')),
            poleLat:Number(field('pole-lat')),poleLon:Number(field('pole-lon')),poleSpin:Number(field('pole-spin')),
            showGhost:checked('toggle-ghost'),showGrid:checked('toggle-grid'),heatmap:checked('toggle-heatmap'),
            choropleth:field('choropleth-select'),
            toggles:{rivers:checked('toggle-rivers'),lakes:checked('toggle-lakes'),roads:checked('toggle-roads'),
                cities:checked('toggle-cities'),peaks:checked('toggle-peaks'),txCounties:checked('toggle-tx-counties')},
            theme:field('theme-select'),skin:field('skin-select'),showBorder:checked('toggle-container'),
            clip:checked('toggle-clip'),compareSplit
        };
        if (!valid(state)) throw new Error('Current map settings cannot be shared.');
        return state;
    }

    /** @param {SharedMapState} state @param {string} currentUrl */
    function urlFor(state,currentUrl) {
        if (!valid(state)) throw new Error('Map settings are invalid.');
        const url = new URL(currentUrl);
        url.search = '';
        url.hash = `map=${encodeURIComponent(JSON.stringify(state))}`;
        return url.toString();
    }

    /** @param {string} hash @returns {SharedMapState|null} */
    function parse(hash) {
        if (!hash.startsWith('#map=')) return null;
        if (hash.length > 4096) throw new Error('Map link is too large.');
        /** @type {unknown} */ let decoded;
        try { decoded = JSON.parse(decodeURIComponent(hash.slice(5))); }
        catch { throw new Error('Map link could not be read.'); }
        if (!valid(decoded)) throw new Error('Map link has unsupported settings.');
        return decoded;
    }
    return {capture,urlFor,parse};
})();
globalThis.TexasMapShareState = TexasMapShareState;
