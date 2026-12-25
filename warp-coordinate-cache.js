// @ts-check
/** One warp family; bounded endpoint storage for strength-only updates. */
var TexasWarpCoordinateCache=(()=>{
    /** @param {{pointLimit?:number,entryLimit?:number}} [options] */
    function create({pointLimit=100000,entryLimit=16384}={}){
        if(!Number.isInteger(pointLimit)||pointLimit<1||!Number.isInteger(entryLimit)||entryLimit<1)throw new Error('Invalid coordinate cache budget.');
        /** @type {Map<number,Float64Array>} */const entries=new Map();
        let family='',points=0,strength=1,id=0,cursor=0,hits=0,builds=0,generation=0,owner=-1;
        /** @type {Float64Array|null} */let active=null;
        /** @type {number[]} */let building=[];
        /** @type {((lon:number,lat:number)=>WarpComponents)|null} */let components=null;
        /** @param {string} key @param {(lon:number,lat:number)=>WarpComponents} compute @param {number} amount */
        function configure(key,compute,amount){
            if(key!==family){entries.clear();points=0;family=key;}
            ++generation;
            components=compute;strength=Math.max(0,Math.min(1,amount));active=null;building=[];
        }
        /** @param {number} nextId */
        function begin(nextId){
            id=nextId;cursor=0;building=[];active=entries.get(id)||null;owner=generation;
            if(active){entries.delete(id);entries.set(id,active);++hits;}else ++builds;
        }
        /** @param {number} lon @param {number} lat @returns {WarpPoint} */
        function point(lon,lat){
            if(owner!==generation)throw new Error('Warp coordinate cache context changed.');
            if(!components)throw new Error('Warp coordinate cache has no context.');
            let c,offset=0;
            if(active){if(cursor>=active.length)throw new Error('Registered feature stream changed.');c=active;offset=cursor;}
            else{c=components(lon,lat);building.push(...c);}
            cursor+=5;
            if(c[offset+4])return [c[offset+2],c[offset+3]];
            return [c[offset]*(1-strength)+c[offset+2]*strength,c[offset+1]*(1-strength)+c[offset+3]*strength];
        }
        function finish(){
            if(owner!==generation)throw new Error('Warp coordinate cache context changed.');
            if(active){if(cursor!==active.length)throw new Error('Registered feature stream changed.');return;}
            const count=building.length/5;
            if(count>pointLimit){building=[];return;}
            while(entries.size&&(points+count>pointLimit||entries.size>=entryLimit)){
                const oldest=entries.keys().next().value;
                if(oldest===undefined)break;
                points-=/** @type {Float64Array} */(entries.get(oldest)).length/5;entries.delete(oldest);
            }
            entries.set(id,new Float64Array(building));points+=count;building=[];
        }
        function clear(){++generation;entries.clear();points=0;family='';active=null;building=[];components=null;}
        /** @param {number} key */
        function remove(key){const old=entries.get(key);if(old){points-=old.length/5;entries.delete(key);}}
        return {configure,begin,point,finish,clear,remove,getState:()=>({points,entries:entries.size,bytes:points*40,hits,builds})};
    }
    return {create};
})();
globalThis.TexasWarpCoordinateCache=TexasWarpCoordinateCache;
