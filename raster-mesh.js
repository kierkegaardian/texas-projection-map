// @ts-check

/** Project each grid vertex once, then emit the existing texture triangle layout. */
var TexasRasterMesh = (() => {
    /** @typedef {(lon:number,lat:number)=>WarpPoint|null} Project */
    /** @param {Project} project @param {number} width @param {number} height @param {number} step */
    function* build(project, width, height, step) {
        if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0 || !Number.isFinite(step) || step < 4 || step > 36) {
            throw new Error("Invalid raster mesh dimensions or detail.");
        }
        /** @type {number[]} */
        const vertices = [];
        /** @param {WarpPoint} p @param {number} u @param {number} v */
        const append = (p,u,v) => vertices.push(p[0] / width * 2 - 1, 1 - p[1] / height * 2, u,v);
        const columns = Math.ceil(360 / step);
        /** @param {number} lat */
        const row = lat => Array.from({length:columns+1},(_,i)=>project(Math.min(180,-180+i*step),lat));
        let upper = row(90);
        for (let lat=90;lat>-90;lat-=step) {
            const lat1 = Math.max(-90,lat-step);
            const lower = row(lat1);
            for (let i=0;i<columns;++i) {
                const a=upper[i], b=upper[i+1], c=lower[i+1], d=lower[i];
                if (!a || !b || !c || !d || ![...a,...b,...c,...d].every(Number.isFinite)) continue;
                const dx=Math.max(a[0],b[0],c[0],d[0])-Math.min(a[0],b[0],c[0],d[0]);
                const dy=Math.max(a[1],b[1],c[1],d[1])-Math.min(a[1],b[1],c[1],d[1]);
                if (dx>width*0.65 || dy>height*0.65) continue;
                const u0=Math.min(360,i*step)/360, u1=Math.min(360,(i+1)*step)/360;
                const v0=(90-lat)/180, v1=(90-lat1)/180;
                append(a,u0,v0); append(b,u1,v0); append(c,u1,v1);
                append(a,u0,v0); append(c,u1,v1); append(d,u0,v1);
            }
            upper=lower;
            yield;
        }
        return new Float32Array(vertices);
    }

    /** @param {Project} project @param {number} width @param {number} height @param {number} step */
    function immediate(project,width,height,step) {
        const work=build(project,width,height,step);
        let next=work.next();
        while (!next.done) next=work.next();
        return next.value;
    }
    return {build,immediate};
})();
globalThis.TexasRasterMesh=TexasRasterMesh;
