// @ts-check

/** Move existing background groups around the country canvas without cloning paths. */
var TexasMapComposition = (() => {
    const ns = 'http://www.w3.org/2000/svg';
    /** @param {{host:HTMLElement, main:SVGGElement, world:SVGGElement, ghost:SVGGElement, grid:SVGGElement, clip:SVGClipPathElement, mask?:SVGMaskElement}} options */
    function create({host,main,world,ghost,grid,clip,mask}) {
        const background = document.createElementNS(ns,'svg');
        background.classList.add('gpu-vector-background');
        background.setAttribute('aria-hidden','true');
        const defs = document.createElementNS(ns,'defs');
        const localClip = document.createElementNS(ns,'clipPath');
        localClip.id = 'gpu-background-container-clip';
        const localMask = document.createElementNS(ns,'mask');
        localMask.id = 'gpu-background-container-mask';
        localMask.style.maskType = 'alpha';
        defs.append(localClip,localMask);
        const group = document.createElementNS(ns,'g');
        background.append(defs,group);
        host.insertBefore(background,host.firstChild);
        const homes = [ghost,grid].map(node=>{
            const parent=node.parentNode;
            if (!parent) throw new Error('Map background layer is detached.');
            return {node,parent,next:node.nextSibling};
        });
        let active=false,clipMarkup='',maskMarkup='';
        /** @param {Element} node @param {string} key @param {string|null} value */
        function attribute(node,key,value) {
            if(node.getAttribute(key)===value)return;
            if(value===null)node.removeAttribute(key);else node.setAttribute(key,value);
        }
        function sync() {
            if(!active)return;
            attribute(group,'transform',main.getAttribute('transform'));
            const clipping=world.getAttribute('clip-path');
            attribute(group,'clip-path',clipping ? `url(#${localClip.id})` : null);
            const masking=world.getAttribute('mask');
            if(masking&&!mask)throw new Error('GPU background mask source is missing.');
            attribute(group,'mask',masking ? `url(#${localMask.id})` : null);
            // Both background layers used this same container clip before moving.
            // A local definition avoids cross-SVG fragment resolution differences.
            ghost.removeAttribute('clip-path');
            ghost.removeAttribute('mask');
            const markup=clip.innerHTML;
            if(markup!==clipMarkup){
                localClip.replaceChildren(...Array.from(clip.childNodes,node=>node.cloneNode(true)));
                clipMarkup=markup;
            }
            attribute(localClip,'clipPathUnits',clip.getAttribute('clipPathUnits'));
            attribute(localClip,'transform',clip.getAttribute('transform'));
            if(masking&&mask){
                const markup=mask.innerHTML;
                if(markup!==maskMarkup){
                    localMask.replaceChildren(...Array.from(mask.childNodes,node=>node.cloneNode(true)));
                    maskMarkup=markup;
                }
                for(const key of ['x','y','width','height','maskUnits','maskContentUnits','transform']){
                    attribute(localMask,key,mask.getAttribute(key));
                }
                localMask.style.maskType=mask.style.maskType||'alpha';
            }
        }
        /** @param {boolean} value */
        function setActive(value) {
            if(active!==value){
                active=value;
                if(active)homes.forEach(({node})=>group.append(node));
                else {
                    homes.forEach(({node,parent,next})=>parent.insertBefore(node,next));
                    attribute(ghost,'clip-path',world.getAttribute('clip-path'));
                    attribute(ghost,'mask',world.getAttribute('mask'));
                }
                background.style.display=active?'block':'none';
            }
            sync();
        }
        background.style.display='none';
        function dispose(){setActive(false);background.remove();}
        return {setActive,sync,dispose};
    }
    return {create};
})();
globalThis.TexasMapComposition=TexasMapComposition;
