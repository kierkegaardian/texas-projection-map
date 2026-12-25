// @ts-check
/** @typedef {Record<string,unknown>} LessonSetupPreset */
/** Lesson controls, shared by change detection and event filtering. */
var TexasLessonSetup = (() => {
    /** @type {[string,string,string][]} */
    const fields = [
        ['baseProjection','projection-select','Projection'],
        ['warpStrength','warp-strength','Warp strength'],
        ['radialExponent','radial-exponent','Radial exponent'],
        ['warpMode','warp-mode','Warp mode'],
        ['meshSegments','mesh-segments','Mesh detail'],
        ['poleLat','pole-lat','Pole latitude'],
        ['poleLon','pole-lon','Pole longitude'],
        ['poleSpin','pole-spin','Pole spin'],
        ['showGhost','toggle-ghost','Ghost outline'],
        ['showGrid','toggle-grid','Grid'],
        ['heatmap','toggle-heatmap','Distortion heatmap'],
        ['choropleth','choropleth-select','Statistical coloring'],
        ['quizMode','quiz-mode','Practice mode'],
        ['containerBorder','toggle-container','Container border'],
        ['clip','toggle-clip','Clipping'],
        ['clickContainer','toggle-click-container','Click-to-select container'],
        ['weatherProvider','weather-provider','Weather provider'],
        ['toggles.weather','toggle-weather','Weather'],
        ['toggles.rivers','toggle-rivers','Rivers'],
        ['toggles.lakes','toggle-lakes','Lakes'],
        ['toggles.roads','toggle-roads','Roads'],
        ['toggles.cities','toggle-cities','Cities'],
        ['toggles.peaks','toggle-peaks','Peaks'],
        ['toggles.txCounties','toggle-tx-counties','Texas counties']
    ];
    const ids=new Set(fields.map(([,id])=>id));
    /** @param {LessonSetupPreset} preset @param {Document} doc */
    function differences(preset,doc) {
        /** @type {string[]} */ const changed=[];
        for (const [key,id,label] of fields) {
            const [group,child]=key.split('.');
            const record=child ? preset[group] : preset;
            if (!record || typeof record !== 'object' || !Object.hasOwn(record,child || group)) continue;
            const expected=/** @type {LessonSetupPreset} */(record)[child || group];
            const el=doc.getElementById(id);
            if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement)) {changed.push(label);continue;}
            const actual=typeof expected==='boolean' ? el instanceof HTMLInputElement && el.checked
                : typeof expected==='number' ? Number(el.value) : el.value;
            const equal=typeof expected==='number' && typeof actual==='number'
                ? Number.isFinite(actual) && Math.abs(expected-actual)<1e-9 : expected===actual;
            if (!equal) changed.push(label);
        }
        return changed;
    }
    /** Coalesce input/change bursts; do not observe unrelated notes, themes or camera controls.
     * @param {Document} doc @param {()=>void} refresh */
    function watch(doc,refresh) {
        let queued=false,disposed=false;
        /** @param {Event} event */
        function handle(event) {
            if (!(event.target instanceof Element) || !ids.has(event.target.id) || queued) return;
            queued=true;
            queueMicrotask(()=>{queued=false;if (!disposed) refresh();});
        }
        doc.addEventListener('input',handle,true);doc.addEventListener('change',handle,true);
        return ()=>{disposed=true;doc.removeEventListener('input',handle,true);doc.removeEventListener('change',handle,true);};
    }
    /** Keep the mobile quiz prompt below the notice without measuring on input events.
     * @param {HTMLElement} map @param {HTMLElement} notice */
    function layout(map,notice) {
        const observer=new ResizeObserver(()=>{
            const bottom=notice.offsetHeight ? notice.offsetTop+notice.offsetHeight+8 : 0;
            const value=`${bottom}px`;
            if (map.style.getPropertyValue('--map-notice-bottom')!==value) map.style.setProperty('--map-notice-bottom',value);
        });
        observer.observe(notice);
        observer.observe(map);
        return ()=>{observer.disconnect();map.style.removeProperty('--map-notice-bottom');};
    }
    return {differences,watch,layout};
})();
globalThis.TexasLessonSetup=TexasLessonSetup;
