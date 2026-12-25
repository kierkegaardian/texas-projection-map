// @ts-check
/// <reference lib="webworker" />
/* global importScripts, d3, TexasWarpProjector, TexasWarpInverse */

importScripts("worker-tasks.js","vendor/d3.v7.min.js", "container-path.js", "warp-utils.js", "warp-mesh.js", "warp-mesh-bytes.js", "warp-mesh-wasm.js", "warp-projector.js", "warp-geometry.js", "warp-state.js", "warp-invert.js", "warp-analysis.js", "raster-mesh.js", "vector-geometry.js");
// Each kernel owns a fixed memory page copied from an immutable worker snapshot.
TexasWarpMesh.create = TexasWarpMeshWasm.create;

/** @typedef {{analysisOnly?:false,options:WarpOptions,containerRevision:number,preview:boolean,gridStep:number,heatmap?:boolean,vector?:boolean,raster?:{width:number,height:number,step:number}}} ProjectionInput */
/** @typedef {{analysisOnly:true,snapshot:WarpSnapshot,geometryVersion:number,heatmap?:boolean,gridStep?:number}} AnalysisInput */
/** @typedef {{full:object[],preview:object[]}} ProjectionDatasets */
/** @typedef {{type:"container",revision:number,feature:ContainerFeature,width:number,height:number}} ContainerInput */
/** @typedef {{path:string|null,scale:number,translate:WarpPoint}} ContainerPresentation */
/** @typedef {{snapshot:PreparedWarp,presentation:ContainerPresentation}} PreparedContainer */
/** @typedef {{type:"init",datasets:ProjectionDatasets}|ContainerInput|{type:"cancel",id:number}|{type:"compute",id:number,payload:ProjectionInput|AnalysisInput}} ProjectionMessage */

/** @typedef {{kind:"projection",snapshot:PreparedWarp,container:ContainerPresentation,paths:(string|null)[],gridPaths:(string|null)[],inverseGrid:WarpInverseGrid|null,computeMs:number,heatmap:WarpHeatmap|null,vector:PackedVector|null,raster:Float32Array<ArrayBuffer>|null}} ProjectionOutput */
/** @typedef {{kind:"analysis",heatmap:WarpHeatmap|null,gridPaths:(string|null)[]|null,gridStep:number,computeMs:number}} AnalysisOutput */

(() => {
    /** @type {{full:object[],preview:object[]}} */
    let datasets = { full: [], preview: [] };
    /** @type {{id:number,work:Generator<void,ProjectionOutput|AnalysisOutput,unknown>}|null} */
    let active = null;
    const tasks = TexasWorkerTasks.create(step);
    /** @type {{input:ContainerInput,prepared:PreparedContainer|null}|null} */
    let container = null;

    /** @param {ContainerInput} input @param {WarpOptions} options @returns {PreparedContainer} */
    function prepareContainer(input,options) {
        const projection=d3.geoMercator().fitExtent([[50,50],[input.width-50,input.height-50]],input.feature);
        const {path,bounds}=TexasContainerPath.build(projection,input.feature);
        const empty={options,bounds:null,containerCenter:null,radialLUT:null,rotation:null,meshSourcePolygon:null,meshDestPolygon:null};
        const snapshot=TexasWarpState.prepareContainer(projection,input.feature,bounds,empty);
        return {snapshot,presentation:{path,scale:projection.scale(),translate:projection.translate()}};
    }

    /** @param {(lon:number,lat:number)=>WarpPoint} project @returns {GeoPath} */
    function projectedPath(project) {
        return d3.geoPath().projection(d3.geoTransform({
            /** @param {number} lon @param {number} lat */
            point(lon,lat) { this.stream.point(...project(lon,lat)); }
        }));
    }

    /** @param {GeoPath} path @param {number} step
     * @returns {Generator<void,(string|null)[],unknown>} */
    function* buildGrid(path,step) {
        if (!Number.isFinite(step) || step < 1) throw new Error("Invalid distortion grid step.");
        const paths=[];
        for(let x=-180;x<180;x+=step)for(let y=-80;y<=80;y+=step){
            paths.push(path(d3.geoCircle().center([x,y]).radius(2)()));
            yield;
        }
        return paths;
    }

    /** @param {ProjectionInput|AnalysisInput} payload @returns {Generator<void,ProjectionOutput|AnalysisOutput,unknown>} */
    function* calculate(payload) {
        const started = performance.now();
        if(payload.analysisOnly){
            const project=TexasWarpProjector.create(payload.snapshot);
            const gridStep=payload.gridStep??0;
            const gridPaths=gridStep!==0?yield* buildGrid(projectedPath(project),gridStep):null;
            const heatmap=payload.heatmap===false?null:yield* TexasWarpAnalysis.heatmap(project);
            return {kind:"analysis",heatmap,gridPaths,gridStep,computeMs:performance.now()-started};
        }
        if (!container || container.input.revision!==payload.containerRevision) throw new Error("Projection container was superseded.");
        const prepared=container.prepared ||= prepareContainer(container.input,payload.options);
        const snapshot = TexasWarpState.withOptions(prepared.snapshot,payload.options);
        yield;
        const project = TexasWarpProjector.create(snapshot);
        const path = projectedPath(project);
        /** @type {(string|null)[]} */
        const paths = [];
        const packed = payload.vector ? TexasVectorGeometry.create() : null;
        for (const feature of payload.preview ? datasets.preview : datasets.full) {
            const outline = path(feature);
            paths.push(outline);
            if (packed) packed.add(outline);
            yield;
        }
        const gridPaths = payload.gridStep>0?yield* buildGrid(path,payload.gridStep):[];
        const inverse = { bounds: snapshot.bounds, inverseGrid: null };
        yield* TexasWarpInverse.buildGrid(inverse, project);
        const raster = payload.raster ? yield* TexasRasterMesh.build(project,payload.raster.width,payload.raster.height,payload.raster.step) : null;
        const heatmap=payload.heatmap&&!payload.preview?yield* TexasWarpAnalysis.heatmap(project):null;
        return {kind:"projection",snapshot,container:prepared.presentation,paths,gridPaths,inverseGrid:inverse.inverseGrid,heatmap,vector:packed?.finish() || null,raster,computeMs:performance.now()-started };
    }

    function step() {
        if (!active) return;
        const job = active;
        const started = performance.now();
        try {
            do {
                const next = job.work.next();
                if (next.done) {
                    active = null;
                    const result=next.value;
                    /** @type {Transferable[]} */
                    const transfers=[];
                    if(result.heatmap)transfers.push(result.heatmap.values.buffer);
                    if(result.kind==="projection"){
                        if (result.vector) transfers.push(result.vector.vertices.buffer,result.vector.rings.buffer,result.vector.countries.buffer,result.vector.bounds.buffer);
                        if (result.raster) transfers.push(result.raster.buffer);
                    }
                    self.postMessage({ type: "result", id: job.id, result },transfers);
                    return;
                }
            } while (performance.now() - started < 8);
            tasks.schedule();
        } catch (error) {
            active = null;
            self.postMessage({ type: "error", id: job.id, message: error instanceof Error ? error.message : String(error) });
        }
    }

    /** @param {MessageEvent<ProjectionMessage>} event */
    self.onmessage = (event) => {
        const message = event.data;
        if (message.type === "init") {
            datasets = message.datasets;
        } else if (message.type === "container") {
            container={input:message,prepared:null};
        } else if (message.type === "cancel" && active?.id === message.id) {
            tasks.cancel();
            active = null;
            self.postMessage({ type: "cancelled", id: message.id });
        } else if (message.type === "compute") {
            active = { id: message.id, work: calculate(message.payload) };
            tasks.schedule();
        }
    };
})();
