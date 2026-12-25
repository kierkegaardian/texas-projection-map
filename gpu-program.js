// @ts-check

/** Compile/link with explicit failure and ownership of temporary shaders. */
var TexasGpuProgram = (() => {
    /** @param {WebGLRenderingContext} gl @param {number} type @param {string} source */
    function shader(gl,type,source) {
        const value=gl.createShader(type);
        if (!value) throw new Error("GPU shader allocation failed.");
        gl.shaderSource(value,source);gl.compileShader(value);
        if (!gl.getShaderParameter(value,gl.COMPILE_STATUS)) {
            const reason=gl.getShaderInfoLog(value);gl.deleteShader(value);
            throw new Error(`GPU shader compile failed: ${reason}`);
        }
        return value;
    }
    /** @param {WebGLRenderingContext} gl @param {string} vertex @param {string} fragment */
    function create(gl,vertex,fragment) {
        const program=gl.createProgram();
        if (!program) throw new Error("GPU program allocation failed.");
        /** @type {WebGLShader[]} */
        const shaders=[];
        try {
            shaders.push(shader(gl,gl.VERTEX_SHADER,vertex));
            shaders.push(shader(gl,gl.FRAGMENT_SHADER,fragment));
            shaders.forEach(value=>gl.attachShader(program,value));gl.linkProgram(program);
            if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(`GPU link failed: ${gl.getProgramInfoLog(program)}`);
            return program;
        } catch (error) {
            gl.deleteProgram(program);throw error;
        } finally {shaders.forEach(value=>gl.deleteShader(value));}
    }
    return {create};
})();
globalThis.TexasGpuProgram=TexasGpuProgram;
