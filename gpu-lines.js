// @ts-check
/** Packed stroke renderer. Experimental; the caller owns visibility and fallback. */
var TexasGpuLines=(()=>{
    const vertex=`attribute vec2 a_center;attribute vec2 a_offset;uniform vec2 u_size;uniform vec3 u_camera;uniform float u_scale;
    void main(){vec2 p=a_center*u_camera.z+u_camera.xy+a_offset*u_scale;gl_Position=vec4(p.x/u_size.x*2.-1.,1.-p.y/u_size.y*2.,0.,1.);}`;
    const fragment=`precision mediump float;uniform vec4 u_color;void main(){gl_FragColor=u_color;}`;
    /** @typedef {PackedStrokeData} Geometry */
    /** @typedef {{width:number,height:number,x:number,y:number,k:number,dpr:number}} View */
    /** @param {HTMLCanvasElement} canvas */
    function create(canvas){
        const context=canvas.getContext('webgl',{alpha:true,antialias:true,stencil:true,depth:false,preserveDrawingBuffer:false});
        if(!context||!context.getContextAttributes()?.stencil)throw new Error('GPU lines require a WebGL stencil buffer.');
        const gl=context;
        /** @type {WebGLProgram|null} */let program=null;
        /** @type {WebGLBuffer|null} */let buffer=null;
        /** @type {Geometry|null} */let uploaded=null;


        let lost=false,disposed=false,uploads=0,draws=0;
        let center=-1,offset=-1;
        /** @type {WebGLUniformLocation|null} */let size=null;
/** @type {WebGLUniformLocation|null} */let camera=null;
/** @type {WebGLUniformLocation|null} */let scale=null;
/** @type {WebGLUniformLocation|null} */let color=null;
        function init(){
            program=TexasGpuProgram.create(gl,vertex,fragment);buffer=gl.createBuffer();
            if(!buffer){gl.deleteProgram(program);program=null;throw new Error('GPU line buffer allocation failed.');}
            center=gl.getAttribLocation(program,'a_center');offset=gl.getAttribLocation(program,'a_offset');
            size=gl.getUniformLocation(program,'u_size');camera=gl.getUniformLocation(program,'u_camera');scale=gl.getUniformLocation(program,'u_scale');color=gl.getUniformLocation(program,'u_color');uploaded=null;
        }
        /** @param {Geometry} data @param {View} view */
        function draw(data,view){
            if(disposed)throw new Error('GPU lines are disposed.');
            if(!Object.values(view).every(Number.isFinite)||view.width<=0||view.height<=0||view.k<=0||view.dpr<=0)throw new Error('Invalid line viewport.');
            const w=Math.round(view.width*view.dpr),h=Math.round(view.height*view.dpr);
            if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||w>4096||h>4096||w*h>4000000)throw new Error('GPU line viewport exceeds capacity.');
            if(lost||gl.isContextLost())return false;if(!program)init();
            if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
            canvas.style.width=view.width+'px';canvas.style.height=view.height+'px';
            gl.viewport(0,0,w,h);gl.useProgram(program);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
            if(uploaded!==data){gl.bufferData(gl.ARRAY_BUFFER,data.vertices,gl.STATIC_DRAW);uploaded=data;++uploads;}
            gl.enableVertexAttribArray(center);gl.enableVertexAttribArray(offset);gl.vertexAttribPointer(center,2,gl.FLOAT,false,16,0);gl.vertexAttribPointer(offset,2,gl.FLOAT,false,16,8);
            gl.uniform2f(size,view.width,view.height);gl.uniform3f(camera,view.x,view.y,view.k);
            gl.disable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);gl.disable(gl.SCISSOR_TEST);gl.disable(gl.BLEND);
            gl.colorMask(true,true,true,true);gl.clearColor(0,0,0,0);gl.clearStencil(0);gl.stencilMask(255);gl.clear(gl.COLOR_BUFFER_BIT|gl.STENCIL_BUFFER_BIT);
            gl.enable(gl.STENCIL_TEST);gl.enable(gl.SCISSOR_TEST);gl.enable(gl.BLEND);
            gl.stencilOp(gl.KEEP,gl.KEEP,gl.REPLACE);
            let reference=0;
            gl.blendEquation(gl.FUNC_ADD);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
            for(let i=0;i<data.ranges.length/3;i++){
                const r=i*3,b=i*5;
                if(!data.ranges[r+1]||data.styles[b+3]===0)continue;
                const s=data.styles[b+4]?view.k:1,pad=data.bounds[b+4]*s+1;
                const x0=Math.max(0,Math.floor((data.bounds[b+0]*view.k+view.x-pad)*view.dpr));
                const x1=Math.min(w,Math.ceil((data.bounds[b+2]*view.k+view.x+pad)*view.dpr));
                const y0=Math.max(0,Math.floor((view.height-(data.bounds[b+3]*view.k+view.y+pad))*view.dpr));
                const y1=Math.min(h,Math.ceil((view.height-(data.bounds[b+1]*view.k+view.y-pad))*view.dpr));
                if(x1<=x0||y1<=y0)continue;
                // Each sample is painted once per feature, preserving its translucent union.
                // Clear before reusing an 8-bit reference so older features cannot reject it.
                if(reference===255){gl.disable(gl.SCISSOR_TEST);gl.clear(gl.STENCIL_BUFFER_BIT);gl.enable(gl.SCISSOR_TEST);reference=0;}
                gl.scissor(x0,y0,x1-x0,y1-y0);gl.uniform1f(scale,s);gl.stencilFunc(gl.NOTEQUAL,++reference,255);
                gl.uniform4fv(color,data.styles.subarray(b,b+4));gl.drawArrays(gl.TRIANGLES,data.ranges[r],data.ranges[r+1]);++draws;
            }
            gl.disable(gl.SCISSOR_TEST);gl.disable(gl.STENCIL_TEST);gl.stencilMask(255);
            const error=gl.getError();if(error!==gl.NO_ERROR)throw new Error('GPU line draw error '+error);
            return !gl.isContextLost();
        }
        const lose=(/** @type {Event} */ event)=>{event.preventDefault();lost=true;program=null;buffer=null;uploaded=null;};
        const restore=()=>{if(!disposed)lost=false;};
        canvas.addEventListener('webglcontextlost',lose);canvas.addEventListener('webglcontextrestored',restore);
        function dispose(){
            if(disposed)return;disposed=true;canvas.removeEventListener('webglcontextlost',lose);canvas.removeEventListener('webglcontextrestored',restore);
            if(!lost){gl.deleteBuffer(buffer);gl.deleteProgram(program);}uploaded=null;buffer=null;program=null;
        }
        return {draw,dispose,context:gl,getState:()=>({lost,disposed,uploads,draws,bytes:uploaded?.vertices.byteLength||0,antialias:gl.getContextAttributes()?.antialias})};
    }
    return {create};
})();
globalThis.TexasGpuLines=TexasGpuLines;
