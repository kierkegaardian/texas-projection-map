// @ts-check
/** @typedef {ReturnType<ReturnType<typeof TexasStrokeGeometry.create>["finish"]>} PackedStrokeData */
/** @typedef {Parameters<ReturnType<typeof TexasStrokeGeometry.create>["begin"]>[0]} PackedStrokeStyle */
/** Bridges original UI features to worker-owned projection with bounded message caching. */
var TexasOverlayProjection=(()=>{
    /** @param {{worker:Worker,featureLimit?:number,wireByteLimit?:number,onBusy?:(busy:boolean)=>void,onError:(message:string)=>void}} options */
    function create(options){
        const {worker}=options;
        const wireByteLimit=options.wireByteLimit??8000000;
        if(!Number.isSafeInteger(wireByteLimit)||wireByteLimit<0)throw new Error('Invalid overlay wire cache budget.');
        const registry=TexasFeatureRegistry.create(options.featureLimit??12000);
        /** @type {WeakMap<object,number>} */
        const ids=new WeakMap();
        /** @type {Map<number,string>} */
        const encoded=new Map();
        // UTF-16 payload accounting excludes engine object/Map overhead. IDs are immutable source identities.
        let encodedBytes=0;
        /** @type {WeakMap<object,{path:string|null,point:WarpPoint,bounds:OverlayBounds,complete:boolean}>} */
        let cache=new WeakMap();
        /** @type {Map<number,object>} */
        const missing=new Map();
        /** @type {Set<number>} */const fullNeeded=new Set();
        /** @type {((ready:boolean)=>void)[]} */
        let waiters=[];
        let nextId=0,revision=0,key="",scheduled=false;
        /** @type {object|null} */
        let sourcePath=null;
        /** @typedef {{input:OverlayInput,resolve:(data:PackedStrokeData|null)=>void,started:boolean}} StrokeRequest */
        /** @type {StrokeRequest|null} */let strokeRequest=null;
        function settleStroke(){const request=strokeRequest;strokeRequest=null;request?.resolve(null);}
        /** @param {boolean} ready */
        function settle(ready){const pending=waiters;waiters=[];pending.forEach(resolve=>resolve(ready));}
        /** @type {ReturnType<typeof TexasProjectionJobs.create<OverlayInput,OverlayOutput>>} */
        const jobs=TexasProjectionJobs.create({worker,onBusy:busy=>{options.onBusy?.(busy);if(!busy&&strokeRequest)schedule();},onError:message=>{
            if(strokeRequest?.started&&!jobs.getState().closed){settleStroke();schedule();}else{missing.clear();fullNeeded.clear();settle(false);settleStroke();}
            options.onError(message);
        },onResult:(result,input)=>{
            if(input.revision!==revision)return;
            if(input.strokes){
                const request=strokeRequest;
                if(request?.input===input){strokeRequest=null;request.resolve(result.strokes??null);}
                if(missing.size)schedule();return;
            }
            input.ids.forEach((id,index)=>{
                const feature=missing.get(id);if(!feature)return;
                cache.set(feature,{complete:!input.boundsOnly,path:result.paths[index],point:[result.points[index*2],result.points[index*2+1]],bounds:[result.bounds[index*4],result.bounds[index*4+1],result.bounds[index*4+2],result.bounds[index*4+3]]});if(!input.boundsOnly||!fullNeeded.has(id)){missing.delete(id);fullNeeded.delete(id);}
            });
            if(!missing.size)settle(true);if(missing.size||strokeRequest)schedule();
        }});
        function schedule(){
            if(scheduled)return;scheduled=true;
            queueMicrotask(()=>{
                scheduled=false;
                if(jobs.getState().closed||strokeRequest?.started)return;
                if(missing.size)jobs.submit({revision,ids:[...missing.keys()],boundsOnly:![...missing.keys()].some(id=>fullNeeded.has(id))});
                else if(strokeRequest&&!jobs.getState().running){strokeRequest.started=true;jobs.submit(strokeRequest.input);}
            });
        }
        /** @param {string} nextKey @param {object|null} path @param {OverlayContext|null} context */
        function configure(nextKey,path,context){
            if(nextKey===key&&path===sourcePath)return false;
            key=nextKey;sourcePath=path;++revision;cache=new WeakMap();missing.clear();fullNeeded.clear();settle(false);settleStroke();jobs.cancel();
            if(context)worker.postMessage({type:"context",revision,context});
            return true;
        }
        /** @param {object} path @param {object[]} features @param {boolean} [boundsOnly] @returns {Promise<boolean>} */
        function prepare(path,features,boundsOnly=false){
            if(path!==sourcePath||jobs.getState().closed)return Promise.resolve(false);
            /** @type {Map<number,object>} */
            const requested=new Map();
            let needed=false,added=false;
            for(const feature of features){
                if(cache.has(feature)&&(boundsOnly||cache.get(feature)?.complete))continue;needed=true;
                let id=ids.get(feature);if(id===undefined){id=++nextId;ids.set(feature,id);}
                requested.set(id,feature);
            }
            if(!needed)return Promise.resolve(true);
            let registration;
            try{registration=registry.retain([...requested.keys()],new Set([...missing.keys(),...(strokeRequest?.input.ids??[])]));}
            catch(error){options.onError(error instanceof Error?error.message:String(error));return Promise.resolve(false);}
            if(registration.removed.length)worker.postMessage({type:"release",ids:registration.removed});
            const entries=registration.added.map(id=>({id,feature:projectable(id,/** @type {object} */(requested.get(id)))}));
            if(entries.length)worker.postMessage({type:"register",entries});
            for(const [id,feature] of requested){
                if(!boundsOnly&&!fullNeeded.has(id)){fullNeeded.add(id);added=true;}
                if(!missing.has(id)){missing.set(id,feature);added=true;}
            }
            const completion=new Promise(resolve=>waiters.push(resolve));
            if(added||!jobs.getState().running)schedule();return completion;
        }
        /** @param {object} path @param {object[]} features @param {PackedStrokeStyle[]} styles @returns {Promise<PackedStrokeData|null>} */
        function prepareStrokes(path,features,styles){
            if(path!==sourcePath||jobs.getState().closed)return Promise.resolve(null);
            if(features.length>2048||features.length!==styles.length)throw new Error('Invalid packed feature count.');
            if(strokeRequest){const active=strokeRequest.started;settleStroke();if(active)jobs.cancel();}
            const requested=features.map(feature=>{let id=ids.get(feature);if(id===undefined){id=++nextId;ids.set(feature,id);}return id;});
            try{
                const registration=registry.retain(requested,new Set(missing.keys()));
                if(registration.removed.length)worker.postMessage({type:'release',ids:registration.removed});
                const originals=new Map(requested.map((id,index)=>[id,features[index]]));
                const entries=registration.added.map(id=>({id,feature:projectable(id,/** @type {object} */(originals.get(id)))}));
                if(entries.length)worker.postMessage({type:'register',entries});
            }catch(error){options.onError(error instanceof Error?error.message:String(error));return Promise.resolve(null);}
            return new Promise(resolve=>{
                strokeRequest={input:{revision,ids:requested,strokes:styles},resolve,started:false};if(!jobs.getState().running)schedule();
            });
        }
        /** Keep descriptive metadata on the UI's original feature. @param {number} id @param {object} feature */
        function projectable(id,feature){
            const cached=encoded.get(id);
            if(cached!==undefined){encoded.delete(id);encoded.set(id,cached);return cached;}
            const value=/** @type {Record<string,unknown>} */(feature);
            const text=JSON.stringify(value.type==='Feature'?{type:'Feature',geometry:value.geometry}:feature),bytes=text.length*2;
            if(bytes<=wireByteLimit){
                while(encoded.size&&(encodedBytes+bytes>wireByteLimit||encoded.size>=16384)){
                    const oldest=encoded.keys().next().value;
                    if(oldest===undefined)break;
                    encodedBytes-=/** @type {string} */(encoded.get(oldest)).length*2;encoded.delete(oldest);
                }
                encoded.set(id,text);encodedBytes+=bytes;
            }
            return text;
        }
        /** @param {object} feature */
        function read(feature){const result=cache.get(feature);if(!result)throw new Error("Overlay geometry is not prepared.");return result;}
        return {configure,prepare,prepareStrokes,prepareBounds:(/** @type {object} */ path,/** @type {object[]} */ features)=>prepare(path,features,true),
            path:(/** @type {object} */ feature)=>{const result=read(feature);if(!result.complete)throw new Error("Overlay path is not prepared.");return result.path;},
            centroid:(/** @type {object} */ feature)=>read(feature).point,
            bounds:(/** @type {object} */ feature)=>read(feature).bounds,
            dispose:()=>{jobs.dispose();registry.clear();encoded.clear();encodedBytes=0;missing.clear();fullNeeded.clear();settle(false);settleStroke();},
            getState:()=>({revision,registered:registry.size,totalRegistered:nextId,featureLimit:options.featureLimit??12000,encodedBytes,wireByteLimit,encodedEntries:encoded.size,pending:missing.size+(strokeRequest?1:0),queue:jobs.getState()})};
    }
    return {create};
})();
globalThis.TexasOverlayProjection=TexasOverlayProjection;
