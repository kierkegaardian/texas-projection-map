// @ts-check
/** @typedef {[number,number]} QuizPoint */
/** @typedef {(lon:number,lat:number)=>QuizPoint|null} QuizProjector */
/** @typedef {((point:QuizPoint)=>QuizPoint|null)&{invert:(point:QuizPoint)=>QuizPoint|null}} QuizContainer */
/** @typedef {{node:SVGElement,draw:()=>void}} QuizDrawing */
var TexasQuizGeometry = (() => {
    /** @param {QuizPoint|null|undefined} point */
    const valid = point => !!point && point.every(Number.isFinite);
    /** @param {SVGElement|null} root */
    function create(root) {
        /** @type {QuizProjector|null} */ let world = null;
        /** @type {QuizContainer|null} */ let container = null;
        /** @type {GeoStreamProjection|null} */ let mapProjection = null;
        /** @type {Map<string,QuizDrawing[]>} */ const groups = new Map();
        /** @type {string|undefined} */ let lastKey;
        /** @param {QuizPoint} point @param {boolean} local */
        function project(point, local) {
            if (local) return container?.(point);
            if (!mapProjection) return world?.(...point);
            /** @type {QuizPoint|null} */ let result = null;
            mapProjection.stream({point(x,y){result=[x,y];},lineStart(){},lineEnd(){},polygonStart(){},polygonEnd(){}}).point(...point);
            return result;
        }
        /** @param {string} tag @param {string} className */
        function node(tag, className) {
            const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
            element.setAttribute('class', className); root?.append(element); return element;
        }
        /** @param {string} key @param {QuizDrawing[]} drawings */
        function replace(key, drawings) {
            for (const old of groups.get(key) || []) old.node.remove();
            groups.set(key, drawings); drawings.forEach(item => item.draw());
        }
        /** @param {SVGElement} element @param {Record<string,number>} attrs @param {boolean} visible */
        function position(element, attrs, visible) {
            element.style.display = visible ? '' : 'none';
            if (visible) for (const [key,value] of Object.entries(attrs)) element.setAttribute(key,String(value));
        }
        /** @param {object[]} features @param {string} className @param {boolean} [local] */
        function features(features, className, local = false) {
            if (!root) return;
            replace(className, features.map(feature => {
                const element = node('path', className);
                return {node:element, draw() {
                    const projection = local ? container : world && (mapProjection || d3.geoTransform({point(lon,lat) {
                        const xy = world?.(lon,lat); if (valid(xy) && xy) this.stream.point(...xy);
                    }}));
                    element.setAttribute('d', projection ? d3.geoPath().projection(projection)(feature) || '' : '');
                }};
            }));
        }
        /** @param {QuizPoint} point @param {string} kind @param {boolean} [local] */
        function marker(point, kind, local = false) {
            if (!root) return;
            const element = node('circle', `quiz-marker ${kind}`);
            element.setAttribute('r',kind === 'target' ? '5.5' : '4.5');
            replace(`marker-${kind}`, [{node:element,draw() {
                const xy = project(point,local);
                position(element,{cx:xy?.[0] ?? 0,cy:xy?.[1] ?? 0},valid(xy));
            }}]);
        }
        /** @param {QuizPoint} a @param {QuizPoint} b */
        function line(a,b) {
            if (!root) return;
            const element = node('line','quiz-line');
            replace('line',[{node:element,draw() {
                const x=project(a,false),y=project(b,false);
                position(element,{x1:x?.[0]??0,y1:x?.[1]??0,x2:y?.[0]??0,y2:y?.[1]??0},valid(x)&&valid(y));
            }}]);
        }
        /** @param {QuizProjector|null} projector @param {QuizContainer|null} projection
         * @param {string} [key] @param {GeoStreamProjection|null} [flatProjection] */
        function publish(projector,projection,key,flatProjection = null) {
            world=projector; container=projection; mapProjection=flatProjection;
            if (key !== undefined && key === lastKey) return false;
            lastKey=key;
            for (const group of groups.values()) for (const item of group) item.draw();
            return true;
        }
        function clear() { for (const group of groups.values()) for (const item of group) item.node.remove(); groups.clear(); }
        return {features,marker,line,publish,clear};
    }
    /** @template T @param {QuizPoint} coords @param {QuizProjector|null} project
     * @param {QuizContainer|null} container @param {(point:QuizPoint)=>T|null} find */
    function landing(coords,project,container,find) {
        const xy=project?.(...coords);
        const lonLat=xy && valid(xy) ? container?.invert(xy) : null;
        return {landing:xy || null,county:lonLat && valid(lonLat) ? find(lonLat) : null,lonLat:lonLat || null};
    }
    return {create,landing};
})();
globalThis.TexasQuizGeometry=TexasQuizGeometry;
