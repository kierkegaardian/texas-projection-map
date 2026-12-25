// @ts-check

var TexasMapExport = (() => {
    const NS = 'http://www.w3.org/2000/svg';
    const STYLE_KEYS = ['display','visibility','opacity','fill','fill-opacity','fill-rule','stroke','stroke-width',
        'stroke-opacity','stroke-linecap','stroke-linejoin','stroke-dasharray','font-family','font-size',
        'font-weight','text-anchor','clip-path','filter'];
    /** @typedef {{getPlatform?:()=>string,Plugins?:{Filesystem?:{writeFile?:(args:{path:string,data:string,directory:string,encoding?:string})=>Promise<{uri:string}>},Share?:{share?:(args:{title:string,text:string,files:string[],dialogTitle:string})=>Promise<unknown>}}}} NativeCapacitor */

    /** @param {SVGSVGElement} source */
    function styledClone(source) {
        const clone = /** @type {SVGSVGElement} */ (source.cloneNode(true));
        const originals = [source,...Array.from(source.querySelectorAll('*'))];
        const copies = [clone,...Array.from(clone.querySelectorAll('*'))];
        originals.forEach((original,index) => {
            if (!(original instanceof SVGElement) || !(copies[index] instanceof SVGElement)) return;
            const computed = getComputedStyle(original);
            const copy = /** @type {SVGElement} */ (copies[index]);
            for (const key of STYLE_KEYS) {
                const value = computed.getPropertyValue(key);
                if (value) copy.style.setProperty(key,value);
            }
            copy.style.setProperty('transition','none');
        });
        clone.querySelectorAll('foreignObject').forEach(node => node.remove());
        return clone;
    }

    /** @param {SVGSVGElement} main @param {number} width @param {number} height @param {SharedMapState} settings @param {{left?:SVGSVGElement,split?:number,background?:string}} [options] */
    function buildSvg(main,width,height,settings,options={}) {
        if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1 || width > 10000 || height > 10000) {
            throw new Error('Map export needs a visible map size.');
        }
        const root = document.createElementNS(NS,'svg');
        root.setAttribute('width',String(Math.round(width)));
        root.setAttribute('height',String(Math.round(height)));
        root.setAttribute('viewBox',`0 0 ${width} ${height}`);
        const title = document.createElementNS(NS,'title');
        title.textContent = `${settings.containerName} projection`;
        const metadata = document.createElementNS(NS,'metadata');
        metadata.setAttribute('id','texas-projection-settings');
        metadata.textContent = JSON.stringify(settings);
        const background = document.createElementNS(NS,'rect');
        background.setAttribute('width','100%');
        background.setAttribute('height','100%');
        background.setAttribute('fill',options.background || '#111');
        root.append(title,metadata,background);
        const right = styledClone(main);
        right.removeAttribute('id');
        right.setAttribute('width',String(width));
        right.setAttribute('height',String(height));
        if (options.left) {
            const split = Math.max(.12,Math.min(.88,options.split ?? .5)) * width;
            const defs = document.createElementNS(NS,'defs');
            const leftClip = document.createElementNS(NS,'clipPath');
            leftClip.setAttribute('id','export-left');
            const leftRect = document.createElementNS(NS,'rect');
            leftRect.setAttribute('width',String(split));
            leftRect.setAttribute('height',String(height));
            leftClip.append(leftRect);
            const rightClip = document.createElementNS(NS,'clipPath');
            rightClip.setAttribute('id','export-right');
            const rightRect = document.createElementNS(NS,'rect');
            rightRect.setAttribute('x',String(split));
            rightRect.setAttribute('width',String(width-split));
            rightRect.setAttribute('height',String(height));
            rightClip.append(rightRect);
            defs.append(leftClip,rightClip);
            root.append(defs);
            const left = styledClone(options.left);
            left.removeAttribute('id');
            left.setAttribute('width',String(width));
            left.setAttribute('height',String(height));
            left.setAttribute('clip-path','url(#export-left)');
            right.setAttribute('clip-path','url(#export-right)');
            root.append(left,right);
            const divider = document.createElementNS(NS,'line');
            divider.setAttribute('x1',String(split));divider.setAttribute('x2',String(split));
            divider.setAttribute('y1','0');divider.setAttribute('y2',String(height));
            divider.setAttribute('stroke','#bf5700');divider.setAttribute('stroke-width','3');
            root.append(divider);
        } else root.append(right);
        return new XMLSerializer().serializeToString(root);
    }

    /** @param {string} svg */
    async function pngFromSvg(svg) {
        const blob = new Blob([svg],{type:'image/svg+xml;charset=utf-8'});
        const url = URL.createObjectURL(blob);
        try {
            const image = new Image();
            await new Promise((resolve,reject) => {
                image.onload = resolve;
                image.onerror = () => reject(new Error('Map image could not be rendered.'));
                image.src = url;
            });
            const canvas = document.createElement('canvas');
            canvas.width = image.naturalWidth;
            canvas.height = image.naturalHeight;
            const context = canvas.getContext('2d');
            if (!context) throw new Error('Canvas export is unavailable.');
            context.drawImage(image,0,0);
            return canvas.toDataURL('image/png');
        } finally {URL.revokeObjectURL(url);}
    }

    /** Keep exported map settings in a standards-compliant UTF-8 PNG iTXt chunk.
     * @param {string} dataUrl @param {SharedMapState} settings
     */
    function embedPngSettings(dataUrl, settings) {
        const prefix = 'data:image/png;base64,';
        if (!dataUrl.startsWith(prefix)) throw new Error('Map PNG data is unavailable.');
        const decoded = atob(dataUrl.slice(prefix.length));
        const png = Uint8Array.from(decoded,char=>char.charCodeAt(0));
        const signature = [137,80,78,71,13,10,26,10];
        if (png.length < 33 || signature.some((byte,index)=>png[index]!==byte) ||
            String.fromCharCode(...png.subarray(12,16)) !== 'IHDR') {
            throw new Error('Map PNG data is invalid.');
        }
        const firstLength = new DataView(png.buffer).getUint32(8);
        const insertAt = 8 + 12 + firstLength;
        if (insertAt > png.length) throw new Error('Map PNG data is incomplete.');
        const keyword = new TextEncoder().encode('TexasProjectionSettings');
        const value = new TextEncoder().encode(JSON.stringify(settings));
        const payload = new Uint8Array(keyword.length + 5 + value.length);
        payload.set(keyword);
        payload.set(value,keyword.length + 5);
        const chunk = new Uint8Array(payload.length + 12);
        const chunkView = new DataView(chunk.buffer);
        chunkView.setUint32(0,payload.length);
        chunk.set([105,84,88,116],4); // iTXt
        chunk.set(payload,8);
        let crc = 0xffffffff;
        for (const byte of chunk.subarray(4,8 + payload.length)) {
            crc ^= byte;
            for (let bit=0;bit<8;bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
        }
        chunkView.setUint32(8 + payload.length,(crc ^ 0xffffffff) >>> 0);
        const combined = new Uint8Array(png.length + chunk.length);
        combined.set(png.subarray(0,insertAt));
        combined.set(chunk,insertAt);
        combined.set(png.subarray(insertAt),insertAt + chunk.length);
        /** @type {string[]} */ const parts=[];
        for(let offset=0;offset<combined.length;offset+=8192)
            parts.push(String.fromCharCode(...combined.subarray(offset,offset+8192)));
        return prefix + btoa(parts.join(''));
    }

    /** @param {'svg'|'png'} format @param {string} data @param {string} filename */
    async function save(format,data,filename) {
        const capacitor = /** @type {Window & {Capacitor?:NativeCapacitor}} */ (window).Capacitor;
        if (capacitor?.getPlatform?.() === 'android') {
            const filesystem = capacitor.Plugins?.Filesystem;
            const share = capacitor.Plugins?.Share;
            if (!filesystem?.writeFile || !share?.share) throw new Error('Android file sharing is unavailable.');
            const written = await filesystem.writeFile({path:filename,data:format === 'png' ? data.split(',')[1] : data,
                directory:'CACHE',...(format === 'svg' ? {encoding:'utf8'} : {})});
            if (!written?.uri) throw new Error('Android did not create the map file.');
            await share.share({title:'Texas Projection map',text:'Save or share this map image.',files:[written.uri],dialogTitle:'Share map'});
            return 'Share sheet opened. Choose a destination to keep the map.';
        }
        const blob = format === 'svg' ? new Blob([data],{type:'image/svg+xml'}) : await (await fetch(data)).blob();
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;anchor.download = filename;
        document.body.append(anchor);anchor.click();anchor.remove();
        setTimeout(()=>URL.revokeObjectURL(url),30000);
        return 'Map download started.';
    }
    return {buildSvg,pngFromSvg,embedPngSettings,save};
})();
globalThis.TexasMapExport = TexasMapExport;
