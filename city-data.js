// @ts-check
/** Validated city data; a lazy practice cache and reusable search-worker parser. */
var TexasCityData=(()=>{
    /** @typedef {{type:'Feature',properties:Record<string,unknown>&{name:string},geometry:{type:'Point',coordinates:[number,number]}}} CityFeature */
    /** @typedef {{type:'FeatureCollection',features:CityFeature[]}} CityCollection */
    /** @param {unknown} value @returns {CityFeature[]} */
    function read(value){
        const collection=/** @type {{type?:unknown,features?:unknown}} */(value||{});
        if(collection.type!=='FeatureCollection'||!Array.isArray(collection.features))throw new Error('Invalid city dataset.');
        return collection.features.map(value=>{
            const f=/** @type {CityFeature} */(value),c=f?.geometry?.coordinates;
            if(f?.type!=='Feature'||f?.geometry?.type!=='Point'||!Array.isArray(c)||!Number.isFinite(c[0])||!Number.isFinite(c[1])||Math.abs(c[0])>180||Math.abs(c[1])>90||typeof f.properties?.name!=='string')throw new Error('Invalid city feature.');
            return f;
        });
    }
    /** @param {unknown} base @param {unknown} custom @returns {CityCollection} */
    function merge(base,custom){
        const unique=new Map();
        for(const f of [...read(base),...read(custom)]){
            const key=`${f.properties.name}|${f.geometry.coordinates.join('|')}`;
            if(!unique.has(key))unique.set(key,f);
        }
        return {type:'FeatureCollection',features:[...unique.values()]};
    }
    /** @param {()=>Promise<unknown>} readBase @param {()=>unknown|Promise<unknown>} readCustom */
    function create(readBase,readCustom){
        /** @type {CityCollection|null} */let data=null;
        /** @type {Promise<CityCollection>|null} */let pending=null;
        function load(){
            if(data)return Promise.resolve(data);
            if(!pending)pending=Promise.all([readBase(),readCustom()]).then(([base,custom])=>data=merge(base,custom)).finally(()=>{pending=null;});
            return pending;
        }
        return {load};
    }
    /** @param {string} path @returns {Promise<unknown>} */
    async function fetchJson(path){const r=await fetch(path);if(!r.ok)throw new Error(`City data HTTP ${r.status}`);return r.json();}
    const shared=create(()=>fetchJson('data/ne_110m_populated_places_simple.json'),()=>/** @type {{customCitiesData?:unknown}} */(globalThis).customCitiesData);
    return {create,merge,fetchJson,load:shared.load};
})();
globalThis.TexasCityData=TexasCityData;
