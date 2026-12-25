// @ts-check
/** Opt-in line composition inside the existing SVG layer order and container mask. */
var TexasLineLayerRenderer=(()=>{
    /** @typedef {{x:number,y:number,k:number,width:number,height:number}} View */
    /** @typedef {ReturnType<typeof TexasOverlayProjection.create>} Provider */
    /** @typedef {{provider:Provider,path:object,revision:number,features:object[],styles:PackedStrokeStyle[]}} Signature */
    /** @typedef {{node:SVGForeignObjectElement,canvas:HTMLCanvasElement,painter:ReturnType<typeof TexasGpuLines.create>,data:PackedStrokeData|null,signature:Signature|null}} Layer */
    /** @param {Signature|null|undefined} previous @param {Signature} next */
    function sameGeometry(previous,next){
        return !!previous&&previous.provider===next.provider&&previous.path===next.path&&previous.revision===next.revision&&
            previous.features.length===next.features.length&&previous.features.every((feature,i)=>{
                const a=previous.styles[i],b=next.styles[i];
                return feature===next.features[i]&&a.width===b.width&&a.scaling===b.scaling&&a.color.every((channel,j)=>channel===b.color[j]);
            });
    }
    /** @param {{onFailure:(message:string)=>void}} options */
    function create(options){
        /** @type {Map<SVGGElement,Layer>} */const layers=new Map();
        /** @type {View|null} */let view=null;
        let disabled=false,disposed=false,error='',publications=0,reuses=0,lastDpr=0;
        /** @param {unknown} reason */
        function fail(reason){
            if(disabled||disposed)return;
            disabled=true;error=reason instanceof Error?reason.message:String(reason);
            for(const layer of layers.values()){layer.painter.dispose();layer.node.remove();}
            layers.clear();options.onFailure(error);
        }
        /** @param {SVGGElement} group */
        function getLayer(group){
            const existing=layers.get(group);if(existing)return existing;
            const node=document.createElementNS('http://www.w3.org/2000/svg','foreignObject');
            node.setAttribute('class','gpu-line-layer');node.style.pointerEvents='none';node.style.display='none';
            const canvas=document.createElement('canvas');canvas.style.display='block';node.appendChild(canvas);group.appendChild(node);
            try{
                const painter=TexasGpuLines.create(canvas);
                canvas.addEventListener('webglcontextlost',()=>{if(layers.get(group)?.canvas===canvas)fail(new Error('GPU line context lost; using SVG.'));});
                const layer={node,canvas,painter,data:null,signature:null};layers.set(group,layer);return layer;
            }catch(reason){node.remove();throw reason;}
        }
        /** @param {Layer} layer @param {PackedStrokeData} data */
        function draw(layer,data){
            if(!view)throw new Error('Line viewport is unavailable.');
            if(!layer.painter.draw(data,{...view,dpr:window.devicePixelRatio||1}))throw new Error('GPU line drawing is unavailable.');
            layer.node.setAttribute('width',String(view.width));layer.node.setAttribute('height',String(view.height));
            layer.node.setAttribute('transform',`translate(${-view.x/view.k},${-view.y/view.k}) scale(${1/view.k})`);
        }
        /** @param {View} next */
        function setView(next){
            const dpr=window.devicePixelRatio||1;
            if(view&&lastDpr===dpr&&Object.entries(next).every(([key,value])=>view?.[/** @type {keyof View} */(key)]===value))return;
            view={...next};lastDpr=dpr;if(disabled||disposed)return;
            try{for(const [group,layer] of layers)if(layer.data&&group.style.display!=='none')draw(layer,layer.data);}catch(reason){fail(reason);}
        }
        /** @param {SVGGElement} group @param {string} className @returns {PackedStrokeStyle} */
        function readStyle(group,className){
            const probe=document.createElementNS('http://www.w3.org/2000/svg','path');
            probe.setAttribute('class',className);group.appendChild(probe);
            try{
                const css=getComputedStyle(probe),rgba=css.stroke.match(/[\d.]+/g)?.map(Number);
                if(!rgba||rgba.length<3||css.strokeLinecap!=='butt'||css.strokeLinejoin!=='miter'||css.strokeDasharray!=='none')throw new Error('Unsupported GPU line style.');
                return {width:parseFloat(css.strokeWidth),color:[rgba[0]/255,rgba[1]/255,rgba[2]/255,(rgba[3]??1)*Number(css.opacity)*Number(css.strokeOpacity)],scaling:css.vectorEffect!=='non-scaling-stroke'};
            }finally{probe.remove();}
        }
        /** @param {SVGGElement} group @param {object[]} features @param {(feature:object)=>string} className
         * @param {ReturnType<typeof TexasOverlayProjection.create>} provider @param {object} path @param {()=>boolean} owns */
        async function paint(group,features,className,provider,path,owns){
            if(disabled||disposed||!view||!owns()||provider.getState().queue.closed)return false;
            try{
                /** @type {Map<string,PackedStrokeStyle>} */const styles=new Map();
                const signature={provider,path,revision:provider.getState().revision,features:features.slice(),styles:features.map(feature=>{
                    const name=className(feature);let style=styles.get(name);if(!style){style=readStyle(group,name);styles.set(name,style);}return style;
                })};
                const previous=layers.get(group),reuse=sameGeometry(previous?.signature,signature);
                const packed=reuse?previous?.data:await provider.prepareStrokes(path,features,signature.styles);
                if(!owns()||disabled||disposed||provider.getState().queue.closed||provider.getState().revision!==signature.revision)return false;
                if(!packed)throw new Error('Packed line calculation failed; using SVG.');
                const layer=getLayer(group);draw(layer,packed);layer.data=packed;layer.signature=signature;if(reuse)++reuses;
                // Publish only after a successful draw. SVG geometry is generated on failure, not in parallel.
                group.querySelectorAll('path').forEach(node=>node.remove());
                layer.node.style.display='';group.style.display='';++publications;return true;
            }catch(reason){if(owns())fail(reason);return false;}
        }
        /** @param {SVGGElement} group */
        function clear(group){const layer=layers.get(group);if(layer){layer.painter.dispose();layer.node.remove();layers.delete(group);}}
        function dispose(){if(disposed)return;disposed=true;for(const group of layers.keys())clear(group);}
        return {paint,setView,clear,dispose,getState:()=>({disabled,disposed,error,publications,reuses,layers:[...layers.values()].map(layer=>layer.painter.getState())})};
    }
    return {create};
})();
globalThis.TexasLineLayerRenderer=TexasLineLayerRenderer;
