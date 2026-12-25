// @ts-check

/** Persistent disclosure controls for information layered over the map. */
var TexasMapPanels = (() => {
    const landscapeQuery = '(max-width: 1000px) and (max-height: 500px)';
    const compactQuery = `(max-width: 720px), ${landscapeQuery}`;
    let nextId = 0;
    /** @param {{host:HTMLElement,label:string}} options */
    function create({host,label}) {
        const media = typeof matchMedia === 'function' ? matchMedia(landscapeQuery) : null;
        let compact = !!media?.matches;
        const expanded = {normal:true,compact:false};
        const button = document.createElement('button');
        button.type = 'button';button.className = 'map-panel-toggle';
        const title = document.createElement('span');button.append(title);
        const content = document.createElement('div');
        content.className = 'map-panel-content';
        content.id = `${host.id || 'map-panel'}-content-${++nextId}`;
        button.setAttribute('aria-controls',content.id);
        content.append(...Array.from(host.childNodes));
        host.append(button,content);host.classList.add('map-panel');
        function paint() {
            const open = expanded[compact?'compact':'normal'];
            button.setAttribute('aria-expanded',String(open));content.hidden = !open;
            host.classList.toggle('map-panel-collapsed',!open);
        }
        /** @param {boolean} value */
        function setExpanded(value) {expanded[compact?'compact':'normal']=value;paint();}
        function toggle() {setExpanded(button.getAttribute('aria-expanded')!=='true');}
        function resize() {compact=!!media?.matches;paint();}
        /** @param {string} value @param {boolean} [warning] */
        function setLabel(value,warning=false) {
            if(title.textContent!==value)title.textContent=value;
            button.classList.toggle('notice-warning',warning);
        }
        /** @param {string} html */
        function setContent(html) {if(content.innerHTML!==html)content.innerHTML=html;}
        button.addEventListener('click',toggle);media?.addEventListener('change',resize);
        setLabel(label);paint();
        function dispose() {
            button.removeEventListener('click',toggle);media?.removeEventListener('change',resize);
            host.replaceChildren(...Array.from(content.childNodes));
            host.classList.remove('map-panel','map-panel-collapsed');
        }
        return {setContent,setLabel,setExpanded,dispose};
    }
    return {create,compactQuery};
})();
globalThis.TexasMapPanels=TexasMapPanels;
