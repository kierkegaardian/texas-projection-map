// @ts-check

/** Keep the full SVG boundary while allowing a composited mask on mobile. */
var TexasContainerBoundary = (() => {
    const ns = 'http://www.w3.org/2000/svg';
    /** @typedef {{x:number,y:number,k:number,width:number,height:number}} CameraViewport */
    /**
     * @param {{svg:SVGSVGElement,world:SVGGElement,groups:SVGGElement[],clip:SVGClipPathElement,preferMask:boolean,getViewport?:()=>CameraViewport|null}} options
     */
    function create({svg,world,groups,clip,preferMask,getViewport}) {
        const found = clip.querySelector('path');
        if (!found || !clip.parentElement) throw new Error('Container boundary path is missing.');
        const source=found;
        const mask = document.createElementNS(ns,'mask');
        mask.id = 'container-alpha-mask';
        mask.setAttribute('maskUnits','userSpaceOnUse');
        mask.setAttribute('maskContentUnits','userSpaceOnUse');
        mask.style.maskType = 'alpha';
        const path = document.createElementNS(ns,'path');
        path.setAttribute('fill','white');
        path.setAttribute('stroke','none');
        mask.append(path);
        clip.parentElement.append(mask);
        let enabled=false,masked=false,cssClip="";
        // Native clipping retains its own hit testing when the geometry API is unavailable.
        const canMask=preferMask && typeof path.isPointInFill==='function';
        /** @param {Element} node @param {string} key @param {string|null} value */
        function attribute(node,key,value) {
            if(node.getAttribute(key)===value)return;
            if(value===null)node.removeAttribute(key);else node.setAttribute(key,value);
        }
        function inverse() {
            const matrix=world.getScreenCTM();
            if(!matrix || !Number.isFinite(matrix.a*matrix.d-matrix.b*matrix.c) || matrix.a*matrix.d-matrix.b*matrix.c===0)return null;
            return matrix.inverse();
        }
        /**
         * The app uses CSS-pixel SVG units and a positive uniform D3 camera.
         * Its already-applied camera avoids a layout read after geometry writes.
         * Other callers retain the measured SVG fallback below.
         * @param {CameraViewport|null} view
         */
        function cameraViewport(view) {
            if(!view || !Object.values(view).every(Number.isFinite) || view.k<=0 || view.width<=0 || view.height<=0)return false;
            const pad=2/view.k;
            const box={x:-view.x/view.k-pad,y:-view.y/view.k-pad,width:view.width/view.k+2*pad,height:view.height/view.k+2*pad};
            if(!Object.values(box).every(Number.isFinite))return false;
            for(const [key,value] of Object.entries(box))attribute(mask,key,String(value));
            return true;
        }
        /** Bound the offscreen surface to the visible viewport, in the group's coordinates. */
        function syncViewport() {
            if(!canMask)return false;
            if(getViewport)return cameraViewport(getViewport());
            const matrix=inverse(),rect=svg.getBoundingClientRect();
            if(!matrix || rect.width<=0 || rect.height<=0)return false;
            const points=[[rect.left,rect.top],[rect.right,rect.top],[rect.right,rect.bottom],[rect.left,rect.bottom]]
                .map(([x,y])=>new DOMPoint(x,y).matrixTransform(matrix));
            if(points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)))return false;
            const pad=2*Math.max(Math.hypot(matrix.a,matrix.b),Math.hypot(matrix.c,matrix.d));
            const x=Math.min(...points.map(p=>p.x))-pad,y=Math.min(...points.map(p=>p.y))-pad;
            const width=Math.max(...points.map(p=>p.x))+pad-x,height=Math.max(...points.map(p=>p.y))+pad-y;
            for(const [key,value] of Object.entries({x,y,width,height}))attribute(mask,key,String(value));
            return true;
        }
        function paint() {
            const next=enabled && canMask && syncViewport();
            for(const group of groups){
                attribute(group,'clip-path',enabled&&!next?`url(#${clip.id})`:null);
                attribute(group,'mask',next?`url(#${mask.id})`:null);
            }
            masked=next;
        }
        /** @param {boolean} value */
        function apply(value){enabled=value;paint();}
        /** Call only after the container path is atomically published. */
        function updatePath() {
            const d=source.getAttribute('d')||'',rule=getComputedStyle(source).clipRule||'nonzero';
            attribute(path,'d',d);
            attribute(path,'fill-rule',rule);
            cssClip=d?`path(${rule}, ${JSON.stringify(d)})`:'';
            paint();
        }
        /** @param {{clientX:number,clientY:number}} event */
        function containsPointer(event) {
            if(!masked)return true;
            const matrix=inverse();
            if(!matrix || !Number.isFinite(event.clientX) || !Number.isFinite(event.clientY))return false;
            const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix);
            return Number.isFinite(point.x)&&Number.isFinite(point.y)&&path.isPointInFill(point);
        }
        function dispose(){apply(false);mask.remove();}
        return {apply,updatePath,syncViewport:paint,containsPointer,dispose,
            getCssClip:()=>cssClip,
            getState:()=>({enabled,backend:masked?'mask':'clip'})};
    }
    return {create};
})();
globalThis.TexasContainerBoundary=TexasContainerBoundary;
