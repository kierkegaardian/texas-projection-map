// @ts-check
/** Immediate country matching plus latest-query city results from a lazy worker. */
var TexasPlaceSearch=(()=>{
    /** @typedef {{kind:'country',name:string,label:string}} CountryPlace */
    /** @typedef {CountryPlace|CityPlace} Place */
    /** @param {string} value */
    const normalize=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
    /** @param {{input:HTMLInputElement,list:HTMLDataListElement,status:HTMLElement,retry:HTMLButtonElement,countries:string[],workerFactory:()=>Worker,onSelect:(place:Place)=>boolean,getIntent?:()=>unknown,isReady?:()=>boolean}} options */
    function create({input,list,status,retry,countries,workerFactory,onSelect,getIntent=()=>0,isReady=()=>true}){
        const countryPlaces=countries.map(name=>({kind:/** @type {const} */('country'),name,label:name}));
        /** @type {CityPlace[]} */let cities=[];
        /** @type {Worker|null} */let worker=null;
        let version=0,failed=false,requesting=false;
        /** @type {unknown} */let searchIntent;
        /** @type {{place:Place,version:number,intent:unknown}|null} */let pendingSelection=null;
        /** @param {string} message */
        function say(message){status.textContent=message;}
        /** @param {Place[]} places */
        function show(places){const fragment=document.createDocumentFragment();for(const place of places.slice(0,30)){const option=document.createElement('option');option.value=place.label;fragment.appendChild(option);}list.replaceChildren(fragment);}
        /** @param {Place} place */
        function select(place){
            if(!isReady()){pendingSelection={place,version,intent:getIntent()};say('Waiting for the map to finish updating…');return;}
            say(onSelect(place)?`Centered on ${place.label}.`:'That location is outside this projection. Try Mercator in Flat World.');
        }
        /** @param {boolean} [error] */
        function mapReady(error=false){
            if(error)searchIntent=Symbol('failed-map');
            const selection=pendingSelection;pendingSelection=null;
            if(!selection||selection.version!==version)return;
            if(selection.intent!==getIntent()){say('Choose a country or city from the list.');return;}
            if(error){say('The map update failed. Update the map and select this place again.');return;}
            select(selection.place);
        }
        function startWorker(){
            if(worker)return worker;
            const current=workerFactory();worker=current;
            current.onmessage=({data})=>{
                if(current!==worker||data.id!==version)return;
                requesting=false;
                if(data.type==='error'){failed=true;retry.hidden=false;say('City search is unavailable. Country search still works. Retry city search.');return;}
                failed=false;retry.hidden=true;cities=data.places;
                const q=normalize(input.value),matchingCountries=countryPlaces.filter(p=>normalize(p.name).includes(q));
                show([...matchingCountries,...cities]);
                if(data.exact&&searchIntent===getIntent())select(data.exact);
                else say(data.total||matchingCountries.length?'Choose a country or city from the list.':'No matching place in the bundled map data.');
            };
            current.onerror=event=>{
                event.preventDefault();if(current!==worker)return;current.terminate();worker=null;
                if(requesting){requesting=false;failed=true;retry.hidden=false;say('City search could not start. Retry city search.');}
            };
            return worker;
        }
        function search(){
            ++version;retry.hidden=true;requesting=false;pendingSelection=null;
            searchIntent=getIntent();
            const q=normalize(input.value),matchingCountries=countryPlaces.filter(p=>normalize(p.name).includes(q));
            const exact=countryPlaces.find(p=>normalize(p.name)===q)||cities.find(p=>normalize(p.label)===q);
            show(matchingCountries);
            if(exact){select(exact);return;}
            if(q.length<2){say('Type at least two letters to search cities.');return;}
            say('Searching offline cities…');requesting=true;
            try{startWorker().postMessage({id:version,query:input.value});}
            catch{requesting=false;failed=true;retry.hidden=false;say('City search could not start. Retry city search.');}
        }
        function retrySearch(){if(failed)search();}
        input.addEventListener('input',search);
        retry.addEventListener('click',retrySearch);
        show(countryPlaces);
        return {mapReady,dispose:()=>{++version;pendingSelection=null;worker?.terminate();worker=null;input.removeEventListener('input',search);retry.removeEventListener('click',retrySearch);}};
    }
    return {create};
})();
globalThis.TexasPlaceSearch=TexasPlaceSearch;
