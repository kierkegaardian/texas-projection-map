// @ts-check
/** Throttled trailing readout that resolves the latest input against current map state. */
var TexasCursorReadout=(()=>{
    /** @template T
     * @param {{intervalMs:number,read:(input:T)=>WarpPoint|null,write:(coords:WarpPoint|null)=>void}} options */
    function create({intervalMs,read,write}){
        if(!Number.isFinite(intervalMs)||intervalMs<0)throw new Error('Invalid cursor update interval.');
        /** @type {T|null} */let latest=null;
        /** @type {number|null} */let frame=null;
        /** @type {number|null} */let timer=null;
        let last=-Infinity,busy=false,generation=0;
        function cancel(){
            ++generation;
            if(frame!==null)cancelAnimationFrame(frame);
            if(timer!==null)clearTimeout(timer);
            frame=timer=null;
        }
        function schedule(){
            if(latest===null||busy||frame!==null||timer!==null)return;
            const owner=generation,delay=Math.max(0,intervalMs-(performance.now()-last));
            if(delay>0){timer=setTimeout(()=>{if(owner!==generation)return;timer=null;schedule();},delay);return;}
            frame=requestAnimationFrame(()=>{
                if(owner!==generation)return;
                frame=null;if(latest===null||busy)return;
                last=performance.now();write(read(latest));
            });
        }
        /** @param {T} input */
        function set(input){latest=input;schedule();}
        function clear(){latest=null;cancel();write(null);}
        // Resolve again after camera/projection publication, even without another move.
        function refresh(){write(null);schedule();}
        /** @param {boolean} active */
        function setBusy(active){
            if(busy===active)return;
            busy=active;
            if(active){cancel();write(null);}else schedule();
        }
        return {set,clear,refresh,setBusy};
    }
    return {create};
})();
globalThis.TexasCursorReadout=TexasCursorReadout;
