// @ts-check
/** @typedef {{containerPolygon:WarpPoint[]|null,clipPolygon:WarpPoint[]|null,containerEdges:Float64Array,maxBoundaryDistance:number}} WarpContainerGeometry */
/** @typedef {WarpSnapshot & WarpContainerGeometry} PreparedWarp */
/** @typedef {{geometry:{type:"Polygon",coordinates:WarpPoint[][]}|{type:"MultiPolygon",coordinates:WarpPoint[][][]}}} ContainerFeature */

var TexasWarpState = (() => {
    const {clamp,resamplePolygon,lonLatToVector,cross3,dot3,norm3} = TexasWarpUtils;
    const LUT_SIZE=720;
    /** @param {PreparedWarp} target */
    function buildMesh(target) {
        if (!target.containerPolygon || !target.containerPolygon.length) return;
        const segments = clamp(Math.round(target.options.meshSegments || 96), 12, 512);
        target.meshDestPolygon = resamplePolygon(target.containerPolygon, segments);
        const radius = 1 / Math.cos(Math.PI / segments);
        /** @type {WarpPoint[]} */
        const src = [];
        for (let i = 0; i < segments; i++) {
            const angle = (i / segments) * Math.PI * 2;
            src.push([radius * Math.cos(angle), radius * Math.sin(angle)]);
        }
        target.meshSourcePolygon = src;
    }

    /** @param {PreparedWarp} target */
    function updateRotation(target) {
        const poleLat = clamp(target.options.poleLat, -90, 90);
        const poleLon = clamp(target.options.poleLon, -180, 180);
        const poleSpin = (target.options.poleSpin || 0) * Math.PI / 180;
        const poleVec = lonLatToVector(poleLon, poleLat);
        const north = [0, 0, 1];
        const axisRaw = cross3(poleVec, north);
        let axis = axisRaw;
        let angle = Math.acos(clamp(dot3(poleVec, north), -1, 1));
        const axisLen = norm3(axisRaw);
        if (axisLen < 1e-6) {
            axis = [1, 0, 0];
            angle = dot3(poleVec, north) < 0 ? Math.PI : 0;
        } else {
            axis = [axisRaw[0] / axisLen, axisRaw[1] / axisLen, axisRaw[2] / axisLen];
        }
        target.rotation = { axis, angle, spin: poleSpin };
    }

    /** @param {PreparedWarp} target @param {number} originX @param {number} originY @param {number} dirX @param {number} dirY */
    function intersectRayPolygon(target, originX, originY, dirX, dirY) {
        let minT = Infinity;
        const edges = target.containerEdges;
        for (let offset = 0; offset < edges.length; offset += 4) {
            const ax = edges[offset];
            const ay = edges[offset + 1];
            const sx = edges[offset + 2] - ax;
            const sy = edges[offset + 3] - ay;
            const rxs = dirX * sy - dirY * sx;
            if (Math.abs(rxs) < 1e-9) continue;
            const offsetX = ax - originX;
            const offsetY = ay - originY;
            const t = (offsetX * sy - offsetY * sx) / rxs;
            const u = (offsetX * dirY - offsetY * dirX) / rxs;
            if (t > 0 && u >= 0 && u <= 1 && t < minT) minT = t;
        }
        return Number.isFinite(minT) ? minT : null;
    }

    /** @param {PreparedWarp} target */
    function buildRadialLUT(target) {
        if (!target.containerCenter || !target.containerEdges.length) {
            target.radialLUT = null;
            target.maxBoundaryDistance = 0;
            return;
        }
        target.radialLUT = new Array(LUT_SIZE);
        let maxDist = 0;
        for (let i = 0; i < LUT_SIZE; i++) {
            const angle = (i / LUT_SIZE) * Math.PI * 2;
            const dirX = Math.cos(angle);
            const dirY = Math.sin(angle);
            const dist = intersectRayPolygon(target, target.containerCenter[0], target.containerCenter[1], dirX, dirY) || 0;
            target.radialLUT[i] = dist;
            if (dist > maxDist) maxDist = dist;
        }
        target.maxBoundaryDistance = maxDist;
    }


    /** @param {WarpSnapshot & Partial<WarpContainerGeometry>} source @param {Partial<WarpOptions>} options @returns {PreparedWarp} */
    function withOptions(source,options) {
        const target={
            options:{...source.options,...options}, bounds:source.bounds,
            containerPolygon:source.containerPolygon || null, clipPolygon:source.clipPolygon || null,
            containerEdges:source.containerEdges || new Float64Array(), maxBoundaryDistance:source.maxBoundaryDistance || 0,
            containerCenter:source.containerCenter,radialLUT:source.radialLUT,
            rotation:source.rotation,meshSourcePolygon:source.meshSourcePolygon,meshDestPolygon:source.meshDestPolygon
        };
        updateRotation(target);buildMesh(target);return target;
    }
    /** @param {(point:WarpPoint)=>WarpPoint} containerProjection @param {ContainerFeature} containerData
     * @param {{x0:number,y0:number,x1:number,y1:number}} bounds @param {WarpSnapshot & Partial<WarpContainerGeometry>} source @returns {PreparedWarp} */
    function prepareContainer(containerProjection,containerData,bounds,source) {
        const target=withOptions(source,{});
        target.bounds={...bounds,width:bounds.x1-bounds.x0,height:bounds.y1-bounds.y0};
        const geom = containerData.geometry;
        const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.coordinates;
        let bestRing = null;
        let bestArea = -Infinity;
        for (const poly of polys) {
            if (!poly || !poly.length || !poly[0] || poly[0].length < 4) continue;
            const projected = poly[0].map(([lon, lat]) => containerProjection([lon, lat]));
            const area = Math.abs(d3.polygonArea(projected));
            if (area > bestArea) {
                bestArea = area;
                bestRing = projected;
            }
        }
        const fullRing = bestRing || [];
        target.containerPolygon = TexasWarpGeometry.boundedRing(fullRing, TexasWarpGeometry.WARP_VERTEX_CAP);
        target.clipPolygon = TexasWarpGeometry.boundedRing(target.containerPolygon, TexasWarpGeometry.CLIP_VERTEX_CAP);
        target.containerCenter = target.containerPolygon.length ? d3.polygonCentroid(target.containerPolygon) : null;
        const geoCenter = containerProjection(d3.geoCentroid(containerData));
        if (target.containerCenter && !d3.polygonContains(target.containerPolygon, target.containerCenter)) {
            target.containerCenter = geoCenter;
        }
        target.containerEdges = TexasWarpGeometry.buildEdges(target.containerPolygon);

        buildRadialLUT(target);
        updateRotation(target);
        buildMesh(target);

        return target;
    }
    return {withOptions,prepareContainer};
})();
globalThis.TexasWarpState=TexasWarpState;
