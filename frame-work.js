// @ts-check

var TexasFrameWork = (() => {
    /**
     * Advance bounded units of work between paints. Cancellation prevents an
     * obsolete projection from publishing a partially built lookup.
     * @param {Iterator<void, void>} work
     * @param {() => void} complete
     * @param {number} [budgetMs]
     * @returns {() => void}
     */
    function schedule(work, complete, budgetMs = 4) {
        let cancelled = false;
        let frame = 0;
        function run() {
            frame = 0;
            if (cancelled) return;
            const start = performance.now();
            do {
                if (work.next().done) {
                    complete();
                    return;
                }
            } while (!cancelled && performance.now() - start < budgetMs);
            if (!cancelled) frame = requestAnimationFrame(run);
        }
        frame = requestAnimationFrame(run);
        return () => {
            cancelled = true;
            if (frame) cancelAnimationFrame(frame);
        };
    }
    return { schedule };
})();
window.TexasFrameWork = TexasFrameWork;
