// @ts-check

/**
 * A bounded worker queue: one running job and one replaceable pending job.
 * Cancellation acknowledges the running job before dispatching its replacement.
 * A generation check prevents an already-posted stale result from publishing.
 */
var TexasProjectionJobs = (() => {
    /**
     * @template {object} Payload
     * @template Result
     * @param {{worker:Worker,onResult:(result:Result,payload:Payload,id:number)=>void,
     * onError:(message:string)=>void,onBusy?:(busy:boolean)=>void}} options
     */
    function create({ worker, onResult, onError, onBusy = () => {} }) {
        /** @typedef {{id:number,payload:Payload}} Job */
        /** @typedef {{type:"result",id:number,result:Result}|{type:"error"|"cancelled",id:number,message?:string}} Reply */
        let version = 0;
        /** @type {Job|null} */
        let running = null;
        /** @type {Job|null} */
        let pending = null;
        let closed = false;

        function dispatch() {
            if (closed || running || !pending) return;
            running = pending;
            pending = null;
            worker.postMessage({ type: "compute", ...running });
        }

        /** @param {MessageEvent<Reply>} event */
        worker.onmessage = (event) => {
            const reply = event.data;
            if (closed || !running || reply.id !== running.id) return;
            const completed = running;
            running = null;
            if (completed.id === version) {
                if (reply.type === "result") onResult(reply.result, completed.payload, completed.id);
                else if (reply.type === "error") onError(reply.message || "Projection calculation failed.");
            }
            dispatch();
            if (!running && !pending) onBusy(false);
        };
        worker.onerror = (event) => {
            if (closed) return;
            event.preventDefault();
            closed = true;
            running = pending = null;
            worker.terminate();
            onBusy(false);
            onError(event.message || "Projection worker could not start. Reload to retry.");
        };

        /** @param {Payload} payload */
        function submit(payload) {
            if (closed) {
                onError("Projection worker is unavailable. Reload to retry.");
                return;
            }
            pending = { id: ++version, payload };
            onBusy(true);
            if (running) worker.postMessage({ type: "cancel", id: running.id });
            dispatch();
        }

        function cancel() {
            ++version;
            pending = null;
            if (running) worker.postMessage({ type: "cancel", id: running.id });
            onBusy(false);
        }

        function dispose() {
            cancel();
            closed = true;
            running = null;
            worker.terminate();
        }

        return { submit, cancel, dispose, getState: () => ({ version, running: running?.id ?? null, pending: pending?.id ?? null, closed }) };
    }

    return { create };
})();
globalThis.TexasProjectionJobs = TexasProjectionJobs;
