// @ts-check
/** Yield worker slices through posted tasks without nesting zero-delay timers. */
var TexasWorkerTasks = (() => {
    /** @param {()=>void} run */
    function create(run) {
        const channel = new MessageChannel();
        let generation = 0, pending = false, closed = false;
        channel.port1.onmessage = (/** @type {MessageEvent<number>} */ event) => {
            if (closed || !pending || event.data !== generation) return;
            pending = false;
            run();
        };
        function schedule() {
            if (closed) throw new Error('Worker task scheduler is closed.');
            if (pending) return;
            pending = true;
            channel.port2.postMessage(++generation);
        }
        function cancel() { pending = false; ++generation; }
        function dispose() {
            cancel(); closed = true;
            channel.port1.close(); channel.port2.close();
        }
        return { schedule, cancel, dispose };
    }
    return { create };
})();
globalThis.TexasWorkerTasks = TexasWorkerTasks;
