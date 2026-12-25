// @ts-check
/** Fixed-memory kernel for immutable worker mesh snapshots. */
var TexasWarpMeshWasm = (() => {
    /** @typedef {{memory:WebAssembly.Memory,source:()=>number,destination:()=>number,result:()=>number,map:(count:number,x:number,y:number)=>void}} MeshExports */
    const module = new WebAssembly.Module(TexasWarpMeshBytes);
    /** @param {ReadonlyArray<Readonly<WarpPoint>>} source @param {ReadonlyArray<Readonly<WarpPoint>>} destination */
    function create(source, destination) {
        const count = source.length;
        if (count > 512 || destination.length !== count) throw new Error('Invalid worker mesh size.');
        const instance = new WebAssembly.Instance(module, {env:{
            /** Retain JS transcendental functions for the near-straight fallback. @param {number} cross @param {number} dot */
            halfAngle:(cross,dot)=>Math.tan(Math.atan2(cross,dot)/2)
        }});
        const api = /** @type {MeshExports} */ (/** @type {unknown} */ (instance.exports));
        const input = new Float64Array(api.memory.buffer, api.source(), count*2);
        const output = new Float64Array(api.memory.buffer, api.destination(), count*2);
        const result = new Float64Array(api.memory.buffer, api.result(), 2);
        for (let i=0;i<count;++i) {
            input[i*2]=source[i][0];input[i*2+1]=source[i][1];
            output[i*2]=destination[i][0];output[i*2+1]=destination[i][1];
        }
        /** @param {number} x @param {number} y @returns {WarpPoint} */
        return (x,y)=>{api.map(count,x,y);return [result[0],result[1]];};
    }
    return {create};
})();
globalThis.TexasWarpMeshWasm = TexasWarpMeshWasm;
