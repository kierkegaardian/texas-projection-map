// @ts-check
/** Bounded LRU registration: active feature IDs are never evicted. */
var TexasFeatureRegistry=(()=>{
    /** @param {number} limit */
    function create(limit){
        if(!Number.isInteger(limit)||limit<1)throw new Error('Feature registry limit must be a positive integer.');
        /** @type {Map<number,true>} */
        const entries=new Map();
        /** @param {number[]} requested @param {Set<number>} protectedIDs */
        function retain(requested,protectedIDs){
            const required=new Set([...protectedIDs,...requested]);
            if(required.size>limit)throw new Error(`Active map layers exceed the ${limit}-feature worker budget.`);
            const added=requested.filter(id=>!entries.has(id));
            for(const id of required){entries.delete(id);entries.set(id,true);}
            /** @type {number[]} */
            const removed=[];
            for(const id of entries.keys()){
                if(entries.size<=limit)break;
                if(required.has(id))continue;
                entries.delete(id);removed.push(id);
            }
            return {added,removed};
        }
        return {retain,get size(){return entries.size;},clear:()=>entries.clear()};
    }
    return {create};
})();
globalThis.TexasFeatureRegistry=TexasFeatureRegistry;
