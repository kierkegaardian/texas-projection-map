// @ts-check
/** Offline flag resolution and image ownership for the two quiz panels. */
var TexasQuizFlags = (()=>{
    /** @typedef {{id?:string|number,properties?:{name?:string}}} FlagFeature */
    /** @param {FlagFeature|null|undefined} feature */
    function country(feature) {
        const name=feature?.properties?.name||'';
        return Object.hasOwn(TexasQuizFlagData.countries,name)?TexasQuizFlagData.countries[name]:null;
    }
    /** @param {FlagFeature|null|undefined} feature */
    function stateCode(feature) { return TexasQuizFlagData.states[feature?.properties?.name||'']?.code || null; }
    /** @param {FlagFeature|null|undefined} feature */
    function state(feature) { return TexasQuizFlagData.states[feature?.properties?.name||'']?.file || null; }
    /** @param {HTMLElement|null} el @param {string} url @param {string} alt @param {string} marker */
    function render(el,url,alt,marker) {
        if(!el)return;
        const hasFlag=!!(url||marker);
        el.classList.toggle('visible',hasFlag);
        const current=el.querySelector('img');
        if(url&&current?.getAttribute('src')===url&&current.alt===(alt||'Quiz flag'))return;
        el.replaceChildren();
        if(!hasFlag)return;
        function unavailable(){
            const message=document.createElement('span');
            message.className='quiz-flag-error';message.setAttribute('role','status');
            message.textContent='Flag image unavailable. Skip this question.';
            el?.replaceChildren(message);
        }
        if(!url){unavailable();return;}
        const img=document.createElement('img');
        img.alt=alt||'Quiz flag';img.decoding='async';
        img.addEventListener('error',()=>{if(img.parentNode===el)unavailable();},{once:true});
        img.src=url;el.appendChild(img);
    }
    return {country,state,stateCode,render};
})();
globalThis.TexasQuizFlags = TexasQuizFlags;
