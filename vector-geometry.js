// @ts-check

/**
 * Pack D3 geographic polygon paths into rings and cover rectangles. Keeping the
 * same rounded coordinates as SVG makes the GPU and hit-test surfaces agree.
 * Nonzero stencil winding handles concave rings, holes and overlapping fans.
 * This deliberately accepts only the M/L/Z polygon grammar emitted by geoPath.
 */
var TexasVectorGeometry = (() => {
    /** @typedef {{vertices:Float32Array<ArrayBuffer>,rings:Uint32Array<ArrayBuffer>,countries:Uint32Array<ArrayBuffer>,bounds:Float32Array<ArrayBuffer>}} VectorGeometry */
    function create() {
        /** @type {number[]} */
        const vertices=[];
        /** @type {number[]} */
        const rings=[];
        /** @type {number[]} */
        const countries=[];
        /** @type {number[]} */
        const bounds=[];
        /** @param {string|null} path */
        function add(path) {
            const firstRing=rings.length/2;
            const startVertex=vertices.length/2;
            let ringStart=-1;
            let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
            const tokens=path?.match(/[MLZ]|[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?/gi) || [];
            if (path && path.replace(/[MLZ]|[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?|[\s,]/gi,"") !== "") {
                throw new Error("Unsupported country path command.");
            }
            function closeRing() {
                if (ringStart<0) return;
                const count=vertices.length/2-ringStart;
                if (count>=3) rings.push(ringStart,count);
                ringStart=-1;
            }
            for (let i=0;i<tokens.length;) {
                const command=tokens[i++];
                if (command==='Z') {closeRing();continue;}
                if (command!=='M' && command!=='L') throw new Error("Invalid polygon command.");
                const x=Number(tokens[i++]),y=Number(tokens[i++]);
                if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error("Invalid polygon coordinate.");
                if (command==='M') {closeRing();ringStart=vertices.length/2;}
                if (ringStart<0) throw new Error("Polygon has no initial point.");
                vertices.push(x,y);
                minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);
            }
            closeRing();
            const cover=vertices.length/2;
            if (vertices.length/2===startVertex) minX=minY=maxX=maxY=0;
            vertices.push(minX,minY,maxX,minY,maxX,maxY,minX,minY,maxX,maxY,minX,maxY);
            countries.push(firstRing,rings.length/2,cover);
            bounds.push(minX,minY,maxX,maxY);
        }
        /** @returns {VectorGeometry} */
        function finish() {
            return {vertices:new Float32Array(vertices),rings:new Uint32Array(rings),countries:new Uint32Array(countries),bounds:new Float32Array(bounds)};
        }
        return {add,finish};
    }
    return {create};
})();
globalThis.TexasVectorGeometry=TexasVectorGeometry;
