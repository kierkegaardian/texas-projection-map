// @ts-check
/// <reference lib="webworker" />
importScripts("worker-tasks.js","vendor/d3.v7.min.js","warp-utils.js","warp-mesh.js","warp-mesh-bytes.js","warp-mesh-wasm.js","warp-projector.js","warp-coordinate-cache.js");
// Worker contexts own immutable snapshots; the main-thread JS kernel stays available as the reference.
TexasWarpMesh.create = TexasWarpMeshWasm.create;

/** @typedef {{kind:"warp",snapshot:WarpSnapshot}|{kind:"flat",baseProjection:string,scale:number,translate:WarpPoint}} OverlayContext */
/** @typedef {{revision:number,ids:number[],boundsOnly?:boolean,strokes?:{width:number,color:[number,number,number,number],scaling:boolean}[]}} OverlayInput */
/** @typedef {[number,number,number,number]} OverlayBounds */
/** @typedef {{paths:(string|null)[],points:Float64Array<ArrayBuffer>,bounds:Float64Array<ArrayBuffer>,computeMs:number,strokes?:ReturnType<ReturnType<typeof TexasStrokeGeometry.create>["finish"]>,coordinateCache?:{points:number,entries:number,bytes:number,hits:number,builds:number}}} OverlayOutput */
/** @typedef {{type:"release",ids:number[]}|{type:"register",entries:{id:number,feature:string}[]}|{type:"context",revision:number,context:OverlayContext}|{type:"compute",id:number,payload:OverlayInput}|{type:"cancel",id:number}} OverlayMessage */

(()=>{
    /** @type {Map<number,object>} */
    const features=new Map();
    const coordinates=TexasWarpCoordinateCache.create();
    /** @type {{revision:number,context:OverlayContext}|null} */
    let current=null;
    /** @type {{id:number,work:Generator<void,OverlayOutput,unknown>}|null} */
    let active=null;
    const tasks = TexasWorkerTasks.create(step);
    /** @param {OverlayContext} context */
    function makeProjection(context){
        if(context.kind==="warp"){
            const project=coordinates.point;
            return d3.geoTransform({point(lon,lat){const [x,y]=project(lon,lat);this.stream.point(x,y);}});
        }
        const factories={mercator:d3.geoMercator,equirectangular:d3.geoEquirectangular,"equal-area":d3.geoEqualEarth,azimuthal:d3.geoAzimuthalEqualArea,orthographic:d3.geoOrthographic};
        const factory=factories[/** @type {keyof typeof factories} */(context.baseProjection)];
        if(!factory)throw new Error("Unsupported overlay projection.");
        return factory().scale(context.scale).translate(context.translate);
    }
    /** @param {OverlayInput} input @returns {Generator<void,OverlayOutput,unknown>} */
    function* calculate(input){
        const started=performance.now();
        if(!current||current.revision!==input.revision)throw new Error("Overlay geometry was superseded.");
        if(input.strokes&&(input.boundsOnly||input.strokes.length!==input.ids.length||input.ids.length>2048))throw new Error('Invalid packed stroke request.');
        if(input.strokes&&typeof TexasStrokeGeometry==='undefined')importScripts('stroke-geometry.js');
        const packed=input.strokes?TexasStrokeGeometry.create(4000000-input.ids.length*48):null;
        const projection=makeProjection(current.context);
        /** @type {OverlayBounds} */let box=[Infinity,Infinity,-Infinity,-Infinity];
        // Observe the same clipped/resampled screen stream that builds the SVG path.
        const path=d3.geoPath().projection({stream(/** @type {GeoStream} */ sink){return projection.stream({
            point(x,y){box[0]=Math.min(box[0],x);box[1]=Math.min(box[1],y);box[2]=Math.max(box[2],x);box[3]=Math.max(box[3],y);sink.point(x,y);},
            lineStart:()=>sink.lineStart(),lineEnd:()=>sink.lineEnd(),polygonStart:()=>sink.polygonStart(),polygonEnd:()=>sink.polygonEnd()
        });}});
        /** @type {(string|null)[]} */
        const paths=[];
        if(packed)path.context(packed.context);
        const points=new Float64Array(input.ids.length*2);
        const bounds=new Float64Array(input.ids.length*4);
        for(let i=0;i<input.ids.length;i++){
            if(current.revision!==input.revision)throw new Error('Overlay geometry was superseded.');
            const feature=features.get(input.ids[i]);
            if(!feature)throw new Error("Overlay feature was not registered.");
            const isPoint=/** @type {{geometry?:{type?:string}}} */(feature).geometry?.type==="Point";
            box=[Infinity,Infinity,-Infinity,-Infinity];
            if(packed){if(isPoint)throw new Error('Points cannot be packed as strokes.');packed.begin(/** @type {NonNullable<OverlayInput["strokes"]>} */(input.strokes)[i]);}
            if(current.context.kind==='warp')coordinates.begin(input.ids[i]);
            const rendered=isPoint||input.boundsOnly?null:path(feature);
            paths.push(packed?null:rendered);
            if(input.boundsOnly&&!isPoint)path.bounds(feature);
            const point=isPoint?path.centroid(feature):[NaN,NaN];
            if(current.context.kind==='warp')coordinates.finish();
            if(packed)packed.end();
            bounds.set(box,i*4);
            points[i*2]=point[0];points[i*2+1]=point[1];yield;
        }
        return {paths,points,bounds,...(packed?{strokes:packed.finish()}:{}),computeMs:performance.now()-started,coordinateCache:coordinates.getState()};
    }
    function step(){
        if(!active)return;const job=active,started=performance.now();
        try{
            do{
                const next=job.work.next();
                if(next.done){active=null;
                    const result=next.value,transfer=[result.points.buffer,result.bounds.buffer];
                    if(result.strokes)transfer.push(result.strokes.vertices.buffer,result.strokes.ranges.buffer,result.strokes.bounds.buffer,result.strokes.styles.buffer);
                    self.postMessage({type:"result",id:job.id,result},transfer);return;}
            }while(performance.now()-started<8);
            tasks.schedule();
        }catch(error){active=null;self.postMessage({type:"error",id:job.id,message:error instanceof Error?error.message:String(error)});}
    }
    /** @param {MessageEvent<OverlayMessage>} event */
    self.onmessage=({data})=>{
        // IDs belong to immutable source feature objects in the bridge. Releasing
        // their GeoJSON registration does not release the bounded endpoint cache.
        if(data.type==="register")for(const entry of data.entries){if(features.has(entry.id))coordinates.remove(entry.id);features.set(entry.id,/** @type {object} */(JSON.parse(entry.feature)));}
        else if(data.type==="release")for(const id of data.ids)features.delete(id);
        else if(data.type==="context"){
            current={revision:data.revision,context:data.context};
            if(data.context.kind==='warp'){
                const snapshot=data.context.snapshot;
                const family=JSON.stringify({...snapshot,options:{...snapshot.options,warpStrength:0}});
                coordinates.configure(family,TexasWarpProjector.createComponents(snapshot),snapshot.options.warpStrength??1);
            }else coordinates.clear();
        }
        else if(data.type==="compute"){active={id:data.id,work:calculate(data.payload)};tasks.schedule();}
        else if(data.type==="cancel"&&active?.id===data.id){
            tasks.cancel();active=null;self.postMessage({type:"cancelled",id:data.id});
        }
    };
})();
