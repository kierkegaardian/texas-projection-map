// @ts-check

/** A requested container is separate from the map currently published on screen. */
var TexasMapRequest = (() => {
    /** @template Value */
    function create() {
        /** @typedef {{revision:number,value:Value,completion:Promise<boolean>,finish:(ok:boolean)=>void,pending:()=>boolean}} Request */
        /** @type {Request|null} */
        let current=null;
        let revision=0;
        let published=0;
        /** @param {Value} value @returns {Request} */
        function replace(value) {
            current?.finish(false);
            /** @type {(ok:boolean)=>void} */
            let finish=()=>{};
            let settled=false;
            const completion=new Promise(resolve=>{finish=ok=>{settled=true;resolve(ok);};});
            current={revision:++revision,value,completion,finish,pending:()=>!settled};
            return current;
        }
        /** Resize the same intent without cancelling callers waiting for its publication. */
        function refresh() {
            if(!current)throw new Error("No container request to resize.");
            if(!current.pending())return replace(current.value);
            current={...current,revision:++revision};
            return current;
        }
        /** @param {number} id */
        function publish(id) {
            if(!current || current.revision!==id)return false;
            published=id;current.finish(true);return true;
        }
        function fail(){current?.finish(false);}
        return {replace,refresh,publish,fail,current:()=>current,published:()=>published};
    }
    return {create};
})();
globalThis.TexasMapRequest=TexasMapRequest;
