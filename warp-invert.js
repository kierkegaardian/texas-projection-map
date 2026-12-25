// @ts-check
/** @typedef {{bounds?:{width:number,height:number}|null,inverseGrid?:WarpInverseGrid|null}} InverseState */
/** @typedef {(lon:number,lat:number)=>WarpPoint} InverseProjector */

/* global TexasWarpUtils */

var TexasWarpInverse = (function() {
    const { clamp } = TexasWarpUtils;
    const GRID_STEP = 4;
    const DEFAULT_BUCKET_SIZE = 80;

    /** @param {number} ix @param {number} iy */
    function bucketKey(ix, iy) {
        return `${ix},${iy}`;
    }

    /** @param {InverseState} state */
    function computeBucketSize(state) {
        const bounds = state && state.bounds;
        if (!bounds || !Number.isFinite(bounds.width) || !Number.isFinite(bounds.height)) return DEFAULT_BUCKET_SIZE;
        const span = Math.max(bounds.width, bounds.height);
        return clamp(span / 14, 40, 160);
    }

    /** @param {InverseState} state @param {InverseProjector} warpPoint @returns {Generator<void,void,unknown>} */
    function* buildGrid(state, warpPoint) {
        const points = [];
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        let processed = 0;
        for (let lat = -90; lat <= 90; lat += GRID_STEP) {
            for (let lon = -180; lon <= 180; lon += GRID_STEP) {
                if (++processed % 32 === 0) yield;
                const [x, y] = warpPoint(lon, lat);
                if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
                points.push({ x, y, lon, lat });
                if (x < minX) minX = x;
                if (y < minY) minY = y;
                if (x > maxX) maxX = x;
                if (y > maxY) maxY = y;
            }
        }
        const cellSize = computeBucketSize(state);
        /** @type {Map<string,WarpInversePoint[]>} */
        const buckets = new Map();
        for (const point of points) {
            if (++processed % 64 === 0) yield;
            const ix = Math.floor((point.x - minX) / cellSize);
            const iy = Math.floor((point.y - minY) / cellSize);
            const key = bucketKey(ix, iy);
            let bucket=buckets.get(key);
            if (!bucket) { bucket=[]; buckets.set(key,bucket); }
            bucket.push(point);
        }
        state.inverseGrid = { step: GRID_STEP, points, buckets, cellSize, minX, minY, maxX, maxY };
    }

    /** @param {InverseState} state @param {InverseProjector} warpPoint */
    function rebuild(state, warpPoint) {
        const work = buildGrid(state, warpPoint);
        while (!work.next().done) { /* Complete immediately when input needs it. */ }
    }

    /** @param {WarpInverseGrid} grid @param {number} x @param {number} y */
    function findNearestSeed(grid, x, y) {
        const { buckets, cellSize, minX, minY, points } = grid;
        if (!buckets || !buckets.size || !Number.isFinite(cellSize) || cellSize <= 0) return null;
        const ix = Math.floor((x - minX) / cellSize);
        const iy = Math.floor((y - minY) / cellSize);

        /** @type {WarpInversePoint[]} */
        let candidates = [];
        for (let ring = 0; ring <= 3; ring++) {
            for (let dx = -ring; dx <= ring; dx++) {
                for (let dy = -ring; dy <= ring; dy++) {
                    if (ring > 0 && Math.abs(dx) !== ring && Math.abs(dy) !== ring) continue;
                    const bucket = buckets.get(bucketKey(ix + dx, iy + dy));
                    if (bucket && bucket.length) candidates = candidates.concat(bucket);
                }
            }
            if (candidates.length) break;
        }

        if (!candidates.length) candidates = points;
        if (!candidates.length) return null;

        let best = null;
        let bestDist = Infinity;
        for (const p of candidates) {
            const dx = x - p.x;
            const dy = y - p.y;
            const dist = dx * dx + dy * dy;
            if (dist < bestDist) {
                bestDist = dist;
                best = p;
            }
        }
        return best;
    }

    /** @param {InverseState} state @param {InverseProjector} warpPoint @param {number} x @param {number} y @returns {WarpPoint|null} */
    function invert(state, warpPoint, x, y) {
        if (!state.inverseGrid || !state.inverseGrid.points.length) return null;
        const best = findNearestSeed(state.inverseGrid, x, y);
        if (!best) return null;
        let lon = best.lon;
        let lat = best.lat;
        let step = state.inverseGrid.step / 2;
        for (let iter = 0; iter < 3; iter++) {
            let localBest = { lon, lat, dist: Infinity };
            for (const dLon of [-step, 0, step]) {
                for (const dLat of [-step, 0, step]) {
                    const testLon = clamp(lon + dLon, -180, 180);
                    const testLat = clamp(lat + dLat, -90, 90);
                    const [px, py] = warpPoint(testLon, testLat);
                    const dx = x - px;
                    const dy = y - py;
                    const dist = dx * dx + dy * dy;
                    if (dist < localBest.dist) {
                        localBest = { lon: testLon, lat: testLat, dist };
                    }
                }
            }
            lon = localBest.lon;
            lat = localBest.lat;
            step /= 2;
        }
        // Refine the coarse seed without increasing the grid or accepting a worse forward fit.
        // A singular Jacobian leaves the bounded coarse result intact.
        for (let iter=0; iter<8; iter++) {
            const p=warpPoint(lon,lat),dx=x-p[0],dy=y-p[1],dist=dx*dx+dy*dy;
            if (dist<1e-12) break;
            const h=0.001,px=warpPoint(lon+h,lat),py=warpPoint(lon,lat+h);
            const a=(px[0]-p[0])/h,b=(py[0]-p[0])/h,c=(px[1]-p[1])/h,d=(py[1]-p[1])/h;
            const determinant=a*d-b*c;
            if (!Number.isFinite(determinant)||Math.abs(determinant)<1e-12) break;
            const dl=(dx*d-b*dy)/determinant,dt=(a*dy-c*dx)/determinant;
            let scale=Math.min(1,8/Math.max(Math.abs(dl),Math.abs(dt))),accepted=false;
            for(let trial=0;trial<6;trial++,scale/=2){
                const nextLon=clamp(lon+dl*scale,-180,180),nextLat=clamp(lat+dt*scale,-90,90),q=warpPoint(nextLon,nextLat);
                const nextDist=(x-q[0])**2+(y-q[1])**2;
                if(nextDist<dist){lon=nextLon;lat=nextLat;accepted=true;break;}
            }
            if(!accepted)break;
        }
        return [lon, lat];
    }

    return {
        buildGrid,
        rebuild,
        invert
    };
})();

globalThis.TexasWarpInverse=TexasWarpInverse;
