// @ts-check
/// <reference lib="webworker" />
importScripts('city-data.js');
/** @typedef {{kind:'city',name:string,country:string,label:string,lon:number,lat:number}} CityPlace */
/** @typedef {CityPlace&{needle:string,rank:number,population:number}} IndexedPlace */
/** @param {string} value */
const normalizePlace=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
(()=>{
    /** @type {Promise<IndexedPlace[]>|null} */let index=null;
    let latest=0;
    function load(){
        if(!index)index=Promise.all([TexasCityData.fetchJson('data/ne_10m_populated_places_simple.json'),TexasCityData.fetchJson('data/custom_cities.json')]).then(([base,custom])=>{
            const features=TexasCityData.merge(base,custom).features;
            const names=new Map();
            for(const f of features){const label=`${f.properties.name} — ${f.properties.adm0name||f.properties.sov0name||'City'}`;names.set(label,(names.get(label)||0)+1);}
            return features.map(f=>{
                const p=f.properties,[lon,lat]=f.geometry.coordinates,country=String(p.adm0name||p.sov0name||'City');
                const baseLabel=`${p.name} — ${country}`,label=names.get(baseLabel)>1?`${baseLabel} (${lat.toFixed(3)}, ${lon.toFixed(3)})`:baseLabel;
                return {kind:/** @type {const} */('city'),name:p.name,country,label,lon,lat,needle:normalizePlace(label),rank:Number(p.scalerank)||0,population:Number(p.pop_max)||0};
            });
        }).catch(error=>{index=null;throw error;});
        return index;
    }
    /** @param {IndexedPlace} p @returns {CityPlace} */
    const publicPlace=({kind,name,country,label,lon,lat})=>({kind,name,country,label,lon,lat});
    /** @param {MessageEvent<{id:number,query:string}>} event */
    self.onmessage=async({data})=>{
        latest=data.id;
        try{
            const places=await load();if(latest!==data.id)return;
            const query=normalizePlace(data.query),matches=places.filter(p=>p.needle.includes(query));
            const exactLabel=matches.filter(p=>normalizePlace(p.label)===query),exactName=matches.filter(p=>normalizePlace(p.name)===query);
            const exact=exactLabel.length===1?exactLabel[0]:exactName.length===1?exactName[0]:null;
            matches.sort((a,b)=>a.rank-b.rank||b.population-a.population||a.label.localeCompare(b.label));
            self.postMessage({type:'results',id:data.id,places:matches.slice(0,20).map(publicPlace),exact:exact?publicPlace(exact):null,total:matches.length});
        }catch(error){if(latest===data.id)self.postMessage({type:'error',id:data.id,message:error instanceof Error?error.message:String(error)});}
    };
})();
