// @ts-check
/** Camera-only selection using worker-projected bounds and stable source identities. */
var TexasLineDetail=(()=>{
    /** @typedef {{properties?:Record<string,unknown>}} LineFeature */
    /** @typedef {{x:number,y:number,k:number,width:number,height:number}} LineViewport */
    /** @type {WeakMap<object,number>} */const keys=new WeakMap();let nextKey=0;
    /** @param {object} feature */
    function key(feature){let id=keys.get(feature);if(id===undefined){id=++nextKey;keys.set(feature,id);}return id;}
    /** @param {LineFeature} feature @param {string} type */
    function rank(feature,type){
        const p=feature.properties||{};
        if(type==='roads')return Number(p.expressway)===1?0:String(p.type||'').toLowerCase().includes('major')?1:2;
        return Number.isFinite(p.scalerank)?Number(p.scalerank):10;
    }
    /** @template {LineFeature} T
     * @param {T[]} features
     * @param {{type:string,viewport:LineViewport,cap:number,bounds:(feature:T)=>OverlayBounds}} options
     * @returns {T[]} */
    function select(features,{type,viewport,cap,bounds}){
        const {x,y,k,width,height}=viewport;
        if(![x,y,k,width,height,cap].every(Number.isFinite)||k<=0||width<=0||height<=0||cap<=0)return [];
        /** @type {{feature:T,rank:number,extent:number,index:number}[]} */const visible=[];
        for(let index=0;index<features.length;index++){
            const feature=features[index],b=bounds(feature);
            if(!b.every(Number.isFinite)||b[0]>b[2]||b[1]>b[3])continue;
            const x0=b[0]*k+x,y0=b[1]*k+y,x1=b[2]*k+x,y1=b[3]*k+y;
            if(x0>width+16||y0>height+16||x1< -16||y1< -16)continue;
            // Clipped AABB extent ranks candidates; it is not visible line length.
            const extent=Math.hypot(Math.max(0,Math.min(width,x1)-Math.max(0,x0)),Math.max(0,Math.min(height,y1)-Math.max(0,y0)));
            visible.push({feature,rank:rank(feature,type),extent,index});
        }
        visible.sort((a,b)=>a.rank-b.rank||b.extent-a.extent||a.index-b.index);
        return visible.slice(0,Math.floor(cap)).map(row=>row.feature);
    }
    return {select,key};
})();
globalThis.TexasLineDetail=TexasLineDetail;
