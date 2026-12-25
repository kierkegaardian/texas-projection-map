// @ts-check
/** @typedef {{kind:'saved'|'unsaved'|'unavailable',retry:(()=>void)|null}} LearningStorageStatus */
var TexasLearningStorage = (() => {
    class LoadError extends Error {}
    /** @param {Storage} storage @param {(status:LearningStorageStatus)=>void} [onStatus] */
    function create(storage,onStatus = () => {}) {
        /** @type {LearningStorageStatus} */ let status={kind:'saved',retry:null};
        /** @type {(()=>void)|null} */ let pending=null;
        /** @param {LearningStorageStatus} next */
        function report(next) { status=next;onStatus(next); }
        /** @param {string} message @returns {never} */
        function failLoad(message) {
            report({kind:'unavailable',retry:null});
            throw new LoadError(message);
        }
        /** @param {string} key @returns {{raw:string|null,value:unknown}} */
        function read(key) {
            /** @type {string|null} */ let raw;
            try { raw=storage.getItem(key); }
            catch { return failLoad('Learner data could not be read.'); }
            if (raw===null) return {raw,value:null};
            try { return {raw,value:JSON.parse(raw)}; }
            catch { return failLoad('Saved learner data could not be opened.'); }
        }
        function retry() {
            if (!pending) return true;
            try { pending(); }
            catch { report({kind:'unsaved',retry});return false; }
            pending=null;report({kind:'saved',retry:null});return true;
        }
        /** @param {string} key @param {unknown} value */
        function save(key,value) {
            pending=()=>storage.setItem(key,JSON.stringify(value));
            return retry();
        }
        return {read,save,retry,failLoad,getStatus:()=>status};
    }
    /** @param {HTMLElement|null} root */
    function mount(root) {
        const message=document.createElement('span'),button=document.createElement('button');
        button.type='button';button.className='secondary';
        root?.replaceChildren(message,button);
        /** @param {LearningStorageStatus} status */
        return status=>{
            if (!root) return;
            root.hidden=status.kind==='saved';root.dataset.state=status.kind;
            if (status.kind==='saved') {message.textContent='';button.onclick=null;return;}
            const unavailable=status.kind==='unavailable';
            message.textContent=unavailable
                ? 'Learner data could not be loaded. Existing records have not been replaced. Reload to try again.'
                : 'Changes are not saved on this device. Keep this app open and retry saving.';
            button.textContent=unavailable?'Reload learners':'Retry saving';
            button.onclick=()=>{if(unavailable)location.reload();else status.retry?.();};
        };
    }
    return {LoadError,create,mount};
})();
globalThis.TexasLearningStorage=TexasLearningStorage;
