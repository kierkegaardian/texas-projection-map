// warp.js

/* global d3, TexasWarpGeometry, TexasWarpUtils, TexasWarpInverse */

window.TexasWarp = (function() {
    /** @type {(() => void) | null} */
    let cancelInverseWork = null;
    let geometryVersion = 0;

    function cancelInverse() {
        if (cancelInverseWork) cancelInverseWork();
        cancelInverseWork = null;
    }

    const state = {
        containerPolygon: null,
        containerCenter: null,
        containerEdges: new Float64Array(),
        clipPolygon: null,
        radialLUT: null,
        maxBoundaryDistance: 0,
        warpPath: null,
        ghostPath: null,
        inverseGrid: null,
        options: {
            baseProjection: "mercator",
            warpStrength: 1,
            radialExponent: 1,
            warpMode: "radial",
            meshSegments: 96,
            poleLat: 90,
            poleLon: 0,
            poleSpin: 0
        },
        bounds: null,
        rotation: null,
        meshSourcePolygon: null,
        meshDestPolygon: null,
        inverseDirty: false
    };

    const warpPoint = TexasWarpProjector.create(state);

    function refreshPaths(worldData) {
        if (!state.warpPath) {
            const warpTransform=d3.geoTransform({point(lon,lat){const [x,y]=warpPoint(lon,lat);this.stream.point(x,y);}});
            state.warpPath=d3.geoPath().projection(warpTransform);
        }
        const bounds=state.bounds;
        const projection=d3.geoEquirectangular().fitExtent([[bounds.x0,bounds.y0],[bounds.x1,bounds.y1]],worldData);
        state.ghostPath=d3.geoPath().projection(projection);
    }

    function build(containerProjection,containerData,worldData,bounds) {
        const snapshot=TexasWarpState.prepareContainer(containerProjection,containerData,bounds,state);
        const inverse={bounds:snapshot.bounds,inverseGrid:null};
        TexasWarpInverse.rebuild(inverse,TexasWarpProjector.create(snapshot));
        publishPrepared(snapshot,inverse.inverseGrid,worldData);
    }

    function setOptions(options, settings = {}) {
        const rebuildInverse = settings.rebuildInverse !== false;
        const previous = state.options;
        state.options = { ...state.options, ...options };
        const rotationChanged = ["poleLat", "poleLon", "poleSpin"].some(key => previous[key] !== state.options[key]);
        const meshChanged = previous.meshSegments !== state.options.meshSegments || previous.warpMode !== state.options.warpMode;
        const inverseChanged = ["baseProjection", "warpStrength", "radialExponent", "warpMode", "meshSegments", "poleLat", "poleLon", "poleSpin"]
            .some(key => previous[key] !== state.options[key]);
        if (rotationChanged || meshChanged) Object.assign(state, TexasWarpState.withOptions(state, {}));
        if (inverseChanged) {
            ++geometryVersion;
            cancelInverse();
            state.inverseDirty = true;
        }
        if (rebuildInverse) commitOptions(settings.deferInverse === true);
    }

    function commitOptions(defer = false) {
        if (!state.inverseDirty) return;
        if (defer && cancelInverseWork) return;
        cancelInverse();
        if (defer) {
            cancelInverseWork = TexasFrameWork.schedule(TexasWarpInverse.buildGrid(state, warpPoint), () => {
                cancelInverseWork = null;
                state.inverseDirty = false;
            });
            return;
        }
        TexasWarpInverse.rebuild(state, warpPoint);
        state.inverseDirty = false;
    }

    // Worker input contains only structured-cloneable math state, never paths or DOM.
    function prepareOptions(options,source=state) {
        return TexasWarpState.withOptions(source,options);
    }

    function publishPrepared(snapshot, inverseGrid, worldData = null) {
        const containerChanged = !state.bounds || !snapshot.bounds ||
            ["x0","y0","x1","y1"].some(key=>state.bounds[key]!==snapshot.bounds[key]);
        ++geometryVersion;
        cancelInverse();
        Object.assign(state, snapshot);
        state.inverseGrid = inverseGrid;
        state.inverseDirty = false;
        if (worldData && (containerChanged || !state.warpPath)) refreshPaths(worldData);
    }

    function getWarpPath() {
        return state.warpPath;
    }

    function getGhostPath() {
        return state.ghostPath;
    }

    function getMaxBoundaryDistance() {
        return state.maxBoundaryDistance;
    }

    function getContainerPolygon() {
        return state.containerPolygon;
    }

    function getClipPolygon() {
        return state.clipPolygon;
    }

    function getPerformanceInfo() {
        return {
            warpVertices: state.containerPolygon ? state.containerPolygon.length : 0,
            clipVertices: state.clipPolygon ? state.clipPolygon.length : 0,
            edgeCount: state.containerEdges.length / 4,
            inverseDirty: state.inverseDirty,
            inversePending: !!cancelInverseWork
        };
    }

    return {
        build,
        prepareOptions,
        publishPrepared,
        setOptions,
        commitOptions,
        warpPoint,
        warpInvertApprox: (x, y) => {
            commitOptions();
            return TexasWarpInverse.invert(state, warpPoint, x, y);
        },
        getWarpPath,
        getGhostPath,
        getMaxBoundaryDistance,
        getContainerPolygon,
        getClipPolygon,
        getGeometryVersion: () => geometryVersion,
        getWarpMode: () => state.options.warpMode,
        getPerformanceInfo
    };
})();
