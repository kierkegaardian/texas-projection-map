// @ts-check

/** Start required local work while the document and other scripts are loading. */
var TexasStartup = (() => {
    const worker = new Worker('projection-worker.js');
    /** @type {string|null} */
    let workerError = null;
    let connected = false;
    worker.onerror = event => {
        event.preventDefault();
        workerError = event.message || 'Projection worker could not start.';
    };
    /** @type {Map<string,Promise<unknown>>} */
    const data = new Map();
    /** Retain early failures until the normal bootstrap error handling runs. */
    /** @type {Map<string,unknown>} */
    const dataErrors = new Map();
    /** @param {string} path @returns {Promise<unknown>} */
    function fetchData(path) {
        return fetch(path).then(response => {
            if (!response.ok) throw new Error(`${path} HTTP ${response.status}`);
            return response.json();
        });
    }
    for (const path of ['texas.json', 'world.json', 'states.json']) {
        const pending = fetchData(path);
        data.set(path, pending);
        pending.catch(error => { dataErrors.set(path, error); });
    }
    /** Optional datasets retain the caller's existing cache and retry ownership.
     * @param {string} path @returns {Promise<unknown>} */
    function loadData(path) { return data.get(path) || fetchData(path); }
    /** Call synchronously after the queue installs its permanent error handler. */
    function connectWorker() {
        if (connected) throw new Error('Projection worker already connected.');
        connected = true;
        if (workerError !== null) {
            worker.dispatchEvent(new ErrorEvent('error', {message:workerError, cancelable:true}));
        }
    }
    return { worker, loadData, connectWorker, dataErrors };
})();
globalThis.TexasStartup = TexasStartup;
