// @ts-check

/** @typedef {[number, number]} WarpPoint */
/** @typedef {{baseProjection:string,warpStrength:number,radialExponent:number,warpMode:string,meshSegments:number,poleLat:number,poleLon:number,poleSpin:number}} WarpOptions */
/** @typedef {{x0:number,y0:number,x1:number,y1:number,width:number,height:number}} WarpBounds */
/** @typedef {{axis:number[],angle:number,spin:number}} WarpRotation */
/** @typedef {{options:WarpOptions,containerCenter:WarpPoint|null,radialLUT:number[]|null,bounds:WarpBounds|null,rotation:WarpRotation|null,meshSourcePolygon:WarpPoint[]|null,meshDestPolygon:WarpPoint[]|null}} WarpSnapshot */
/** @typedef {[number,number,number,number,0|1]} WarpComponents */

var TexasWarpProjector = (() => {
    const { clamp, squareToDisk, meanValueWeights, lonLatToVector, vectorToLonLat, rotateVector } = TexasWarpUtils;
    const LUT_SIZE = 720;
    const MAX_MERCATOR_LAT = 85;
    const MAX_MERCATOR_Y = Math.log(Math.tan(Math.PI / 4 + (MAX_MERCATOR_LAT * Math.PI / 180) / 2));

    /** @param {WarpSnapshot} state @returns {(lon:number,lat:number)=>WarpComponents} */
    function createComponents(state) {
        /** @type {WarpPoint[]|null} */
        let meshSource = null;
        /** @type {WarpPoint[]|null} */
        let meshDestination = null;
        /** @type {((x:number,y:number)=>WarpPoint)|null} */
        let mapMesh = null;
        /** @param {number} lon @param {number} lat @returns {WarpPoint} */
        function rotateLonLat(lon, lat) {
            if (!state.rotation) return [lon, lat];
            const vec = lonLatToVector(lon, lat);
            let rotated = rotateVector(vec, state.rotation.axis, state.rotation.angle);
            const cosS = Math.cos(state.rotation.spin);
            const sinS = Math.sin(state.rotation.spin);
            rotated = [
                rotated[0] * cosS - rotated[1] * sinS,
                rotated[0] * sinS + rotated[1] * cosS,
                rotated[2]
            ];
            return vectorToLonLat(rotated);
        }

        /** @param {number} lon @param {number} lat @returns {WarpPoint} */
        function lonLatToUnit(lon, lat) {
            const [rotLon, rotLat] = rotateLonLat(lon, lat);
            const projection = state.options.baseProjection;
            if (projection === "azimuthal" || projection === "orthographic") {
                const lambda = rotLon * Math.PI / 180;
                const phi = clamp(rotLat, -89.999, 89.999) * Math.PI / 180;
                if (projection === "azimuthal") {
                    // Lambert azimuthal equal-area, polar aspect (center at rotated north pole).
                    const theta = Math.PI / 2 - phi;
                    const r = Math.sin(theta / 2);
                    return [
                        clamp(r * Math.sin(lambda), -1, 1),
                        clamp(r * Math.cos(lambda), -1, 1)
                    ];
                }

                // Orthographic-style "globe": front hemisphere is orthographic,
                // back hemisphere collapses to the horizon ring (quirky but stable).
                const front = Math.sin(phi) >= 0;
                const r = front ? Math.cos(phi) : 1;
                return [
                    clamp(r * Math.sin(lambda), -1, 1),
                    clamp(r * Math.cos(lambda), -1, 1)
                ];
            }

            const u = clamp(rotLon / 180, -1, 1);
            if (projection === "mercator") {
                const clampedLat = clamp(rotLat, -MAX_MERCATOR_LAT, MAX_MERCATOR_LAT);
                const y = Math.log(Math.tan(Math.PI / 4 + (clampedLat * Math.PI / 180) / 2));
                const v = clamp(y / MAX_MERCATOR_Y, -1, 1);
                return [u, v];
            }
            if (projection === "equal-area") {
                const v = clamp(Math.sin(rotLat * Math.PI / 180), -1, 1);
                return [u, v];
            }
            return [u, clamp(rotLat / 90, -1, 1)];
        }

        /** @param {WarpPoint} dir */
        function lookupBoundaryDistance(dir) {
            if (!state.radialLUT) return 0;
            let angle = Math.atan2(dir[1], dir[0]);
            if (angle < 0) angle += Math.PI * 2;
            const t = (angle / (Math.PI * 2)) * LUT_SIZE;
            const i0 = Math.floor(t) % LUT_SIZE;
            const i1 = (i0 + 1) % LUT_SIZE;
            const frac = t - i0;
            return state.radialLUT[i0] * (1 - frac) + state.radialLUT[i1] * frac;
        }

        /** @param {number} lon @param {number} lat @returns {WarpComponents} */
        function warpPoint(lon, lat) {
            if (!state.containerCenter || !state.radialLUT || !state.bounds) return [0, 0, 0, 0, 1];
            const [u, v] = lonLatToUnit(lon, lat);
            const disk = state.options.baseProjection === "azimuthal" || state.options.baseProjection === "orthographic";
            const [dx, dy] = disk ? [u, v] : squareToDisk(u, v);
            const rawRadius = Math.hypot(dx, dy);
            const radialExponent = clamp(state.options.radialExponent || 1, 0.1, 5);
            const scaledRadius = Math.pow(rawRadius, radialExponent);
            const len = Math.hypot(dx, dy);
            const diskPoint = len < 1e-9 ? [0, 0] : [dx / len * scaledRadius, dy / len * scaledRadius];
            /** @type {WarpPoint} */
            let warped;
            if (state.options.warpMode === "mesh" && state.meshSourcePolygon && state.meshDestPolygon) {
                if (!mapMesh || meshSource !== state.meshSourcePolygon || meshDestination !== state.meshDestPolygon) {
                    meshSource = state.meshSourcePolygon;
                    meshDestination = state.meshDestPolygon;
                    mapMesh = TexasWarpMesh.create(meshSource, meshDestination);
                }
                warped = mapMesh(diskPoint[0], -diskPoint[1]);
            } else {
                if (scaledRadius < 1e-9) return [0, 0, state.containerCenter[0], state.containerCenter[1], 1];
                /** @type {WarpPoint} */
                const dir = [diskPoint[0] / scaledRadius, -diskPoint[1] / scaledRadius];
                const boundary = lookupBoundaryDistance(dir);
                warped = [
                    state.containerCenter[0] + dir[0] * boundary * scaledRadius,
                    state.containerCenter[1] + dir[1] * boundary * scaledRadius
                ];
            }

            const baseX = state.bounds.x0 + (u + 1) * 0.5 * state.bounds.width;
            const baseY = state.bounds.y0 + (1 - (v + 1) * 0.5) * state.bounds.height;
            return [baseX, baseY, warped[0], warped[1], 0];
        }


        return warpPoint;
    }
    /** @param {WarpSnapshot} state @returns {(lon:number,lat:number)=>WarpPoint} */
    function create(state) {
        const components=createComponents(state);
        return (lon,lat)=>{
            const c=components(lon,lat);
            if(c[4])return [c[2],c[3]];
            const strength=clamp(state.options.warpStrength??1,0,1);
            return [c[0]*(1-strength)+c[2]*strength,c[1]*(1-strength)+c[3]*strength];
        };
    }
    return { create, createComponents };
})();
globalThis.TexasWarpProjector = TexasWarpProjector;
