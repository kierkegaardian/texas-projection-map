// @ts-check

/** @typedef {ReturnType<ReturnType<typeof TexasVectorGeometry.create>["finish"]>} PackedVector */
/** @typedef {{width:number,height:number,x:number,y:number,k:number,clip:WarpPoint[]|null}} VectorView */

/** Country fill prototype. SVG retains borders, selection, labels and input. */
var TexasGpuVector = (() => {
    const vertex=`attribute vec2 a_pos; uniform vec2 u_size; uniform vec3 u_camera;
        void main(){vec2 p=a_pos*u_camera.z+u_camera.xy;gl_Position=vec4(p.x/u_size.x*2.-1.,1.-p.y/u_size.y*2.,0.,1.);}`;
    const fragment=`precision mediump float;uniform vec4 u_color;void main(){gl_FragColor=u_color;}`;

    /** @param {{host:HTMLElement,onStatus:(active:boolean,error:string)=>void}} options */
    function create({host,onStatus}) {
        /** @type {PackedVector|null} */
        let data=null;
        /** @type {PackedVector|null} */
        let uploaded=null;
        /** @type {Float32Array} */
        let colors=new Float32Array();
        /** @type {VectorView} */
        let view={width:1,height:1,x:0,y:0,k:1,clip:null};
        /** @type {HTMLCanvasElement|null} */
        let canvas=null;
        /** @type {WebGLRenderingContext|null} */
        let gl=null;
        /** @type {WebGLProgram|null} */
        let program=null;
        /** @type {WebGLBuffer|null} */
        let buffer=null;
        /** @type {WebGLUniformLocation|null} */
        let sizeUniform=null;
        /** @type {WebGLUniformLocation|null} */
        let cameraUniform=null;
        /** @type {WebGLUniformLocation|null} */
        let colorUniform=null;
        let position=0,visible=false,lost=false,disposed=false,uploads=0,draws=0;
        let failure="";
        /** @type {number|null} */
        let frame=null;

        function release() {
            if (gl && !lost) {
                gl.deleteBuffer(buffer);gl.deleteProgram(program);
            }
            buffer=null;program=null;uploaded=null;
            canvas?.remove();canvas=null;gl=null;
        }

        function ensure() {
            if (gl || disposed) return;
            const element=document.createElement("canvas");
            element.className="gpu-vector-canvas";
            const context=element.getContext("webgl",{alpha:true,stencil:true,depth:false,antialias:true,preserveDrawingBuffer:false});
            if (!context || !context.getContextAttributes()?.stencil) throw new Error("GPU country rendering needs a stencil buffer.");
            canvas=element;gl=context;
            program=TexasGpuProgram.create(context,vertex,fragment);
            buffer=context.createBuffer();
            if (!buffer) throw new Error("GPU geometry allocation failed.");
            position=context.getAttribLocation(program,"a_pos");
            sizeUniform=context.getUniformLocation(program,"u_size");
            cameraUniform=context.getUniformLocation(program,"u_camera");
            colorUniform=context.getUniformLocation(program,"u_color");
            element.addEventListener("webglcontextlost",event=>{
                if (canvas!==element || disposed) return;
                event.preventDefault();lost=true;failure="GPU country context lost.";
                onStatus(false,failure);
            });
            element.addEventListener("webglcontextrestored",()=>{
                if (canvas!==element || disposed) return;
                release();lost=false;failure="";schedule();
            });
            host.insertBefore(element,host.firstChild);
        }

        function draw() {
            if (disposed || !visible || !data || colors.length!==data.countries.length/3*4 || lost) return;
            ensure();
            if (!gl || !canvas || !program || !buffer) return;
            const dpr=Math.min(2,Math.max(1,window.devicePixelRatio||1));
            const w=Math.max(1,Math.round(view.width*dpr)),h=Math.max(1,Math.round(view.height*dpr));
            if (canvas.width!==w || canvas.height!==h) {canvas.width=w;canvas.height=h;}
            canvas.style.width=`${view.width}px`;canvas.style.height=`${view.height}px`;
            canvas.style.clipPath=view.clip ? `polygon(${view.clip.map(p=>`${p[0]*view.k+view.x}px ${p[1]*view.k+view.y}px`).join(',')})` : 'none';
            gl.viewport(0,0,w,h);gl.useProgram(program);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
            if (uploaded!==data) {gl.bufferData(gl.ARRAY_BUFFER,data.vertices,gl.STATIC_DRAW);uploaded=data;++uploads;}
            gl.enableVertexAttribArray(position);gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);
            gl.uniform2f(sizeUniform,view.width,view.height);gl.uniform3f(cameraUniform,view.x,view.y,view.k);
            gl.disable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);gl.disable(gl.SCISSOR_TEST);
            gl.colorMask(true,true,true,true);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
            gl.enable(gl.STENCIL_TEST);gl.enable(gl.SCISSOR_TEST);gl.disable(gl.BLEND);
            gl.clearStencil(0);
            for (let i=0;i<data.countries.length/3;++i) {
                const offset=i*4;
                const x0=Math.max(0,Math.floor((data.bounds[offset]*view.k+view.x)*dpr));
                const y0=Math.max(0,Math.floor((view.height-(data.bounds[offset+3]*view.k+view.y))*dpr));
                const x1=Math.min(w,Math.ceil((data.bounds[offset+2]*view.k+view.x)*dpr));
                const y1=Math.min(h,Math.ceil((view.height-(data.bounds[offset+1]*view.k+view.y))*dpr));
                if (x1<=x0 || y1<=y0) continue;
                gl.scissor(x0,y0,x1-x0,y1-y0);gl.stencilMask(255);gl.clear(gl.STENCIL_BUFFER_BIT);
                gl.colorMask(false,false,false,false);gl.stencilFunc(gl.ALWAYS,0,255);
                gl.stencilOpSeparate(gl.FRONT,gl.KEEP,gl.KEEP,gl.INCR_WRAP);
                gl.stencilOpSeparate(gl.BACK,gl.KEEP,gl.KEEP,gl.DECR_WRAP);
                for (let ring=data.countries[i*3];ring<data.countries[i*3+1];++ring) {
                    gl.drawArrays(gl.TRIANGLE_FAN,data.rings[ring*2],data.rings[ring*2+1]);++draws;
                }
                gl.colorMask(true,true,true,true);gl.stencilFunc(gl.NOTEQUAL,0,255);gl.stencilMask(0);
                gl.stencilOp(gl.KEEP,gl.KEEP,gl.KEEP);
                gl.uniform4fv(colorUniform,colors.subarray(offset,offset+4));
                gl.drawArrays(gl.TRIANGLES,data.countries[i*3+2],6);++draws;
            }
            gl.disable(gl.SCISSOR_TEST);gl.disable(gl.STENCIL_TEST);gl.stencilMask(255);
            canvas.style.display="block";failure="";onStatus(true,"");
        }

        function schedule() {
            if (frame!==null || disposed || !visible || lost || failure) return;
            frame=requestAnimationFrame(()=>{
                frame=null;
                try {draw();} catch(error) {
                    failure=error instanceof Error?error.message:String(error);
                    release();onStatus(false,failure);
                }
            });
        }
        /** @param {PackedVector} value */
        function setGeometry(value) {data=value;schedule();}
        /** @param {Float32Array} value */
        function setColors(value) {colors=value;schedule();}
        /** @param {VectorView} value */
        function setView(value) {view=value;schedule();}
        /** @param {boolean} value */
        function setVisible(value) {
            visible=value;
            if (!value) {if (canvas) canvas.style.display="none";onStatus(false,"");}
            else schedule();
        }
        const onVisible=()=>{if(document.visibilityState==='visible')schedule();};
        window.addEventListener('pageshow',schedule);document.addEventListener('visibilitychange',onVisible);
        function dispose() {
            disposed=true;
            if(frame!==null)cancelAnimationFrame(frame);frame=null;
            release();data=null;colors=new Float32Array();
            window.removeEventListener('pageshow',schedule);document.removeEventListener('visibilitychange',onVisible);
            onStatus(false,"");
        }
        return {setGeometry,setColors,setView,setVisible,dispose,getStatus:()=>({visible,lost,failure,uploads,draws,bytes:data?.vertices.byteLength||0})};
    }
    return {create};
})();
globalThis.TexasGpuVector=TexasGpuVector;
