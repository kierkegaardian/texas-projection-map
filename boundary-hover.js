// @ts-check

/** Hover transitions must follow a mask boundary even within one SVG element. */
var TexasBoundaryHover = (() => {
    /**
     * @template T
     * @param {{contains:(event:MouseEvent)=>boolean,enter:(event:MouseEvent,value:T,node:Element)=>void,move:(event:MouseEvent,value:T,node:Element)=>void,leave:(value:T,node:Element)=>void}} options
     */
    function create(options) {
        /** @type {{value:T,node:Element}|null} */
        let active=null;
        function clear() {
            const previous=active;active=null;
            if(previous)options.leave(previous.value,previous.node);
        }
        /** @param {MouseEvent} event @param {T} value @param {Element} node */
        function move(event,value,node) {
            if(!options.contains(event)){clear();return;}
            if(active?.node!==node || active?.value!==value){
                clear();active={value,node};options.enter(event,value,node);
            }
            options.move(event,value,node);
        }
        /** @param {Element} node */
        function leave(node){if(active?.node===node)clear();}
        return {move,leave,clear};
    }
    return {create};
})();
globalThis.TexasBoundaryHover=TexasBoundaryHover;
