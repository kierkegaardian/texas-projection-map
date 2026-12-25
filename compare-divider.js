// @ts-check

/** Coalesce drag previews and commit the release position once. */
var TexasCompareDivider = (() => {
    /** @param {{handle:HTMLElement,map:HTMLElement,getSplit:()=>number,onSplit:(fraction:number)=>void,
     * onStart:()=>void,onStop:()=>void}} options */
    function create({handle,map,getSplit,onSplit,onStart,onStop}) {
        /** @type {number|null} */
        let pointer = null;
        /** @type {number|null} */
        let frame = null;
        /** @type {number|null} */
        let pending = null;
        function paint() {
            frame = null;
            if (pending === null) return;
            const x = pending; pending = null;
            const rect = map.getBoundingClientRect();
            if (rect.width > 0) onSplit(Math.max(.12,Math.min(.88,(x-rect.left)/rect.width)));
        }
        /** @param {number} x */
        function preview(x) {
            if (!Number.isFinite(x)) return;
            pending = x;
            if (frame === null) frame = requestAnimationFrame(paint);
        }
        /** @param {PointerEvent} event */
        function down(event) {
            if (pointer !== null || event.button !== 0) return;
            pointer = event.pointerId;
            handle.setPointerCapture(pointer);
            onStart(); preview(event.clientX);
        }
        /** @param {PointerEvent} event */
        function move(event) { if (event.pointerId === pointer) preview(event.clientX); }
        /** @param {PointerEvent} event */
        function stop(event) {
            if (event.pointerId !== pointer) return;
            if (event.type === 'pointerup' && Number.isFinite(event.clientX)) pending = event.clientX;
            if (frame !== null) cancelAnimationFrame(frame);
            paint(); pointer = null;
            onStop();
        }
        /** @param {KeyboardEvent} event */
        function keydown(event) {
            const current = getSplit();
            const delta = event.shiftKey ? .1 : .02;
            const next = ({ArrowLeft:current-delta,ArrowDown:current-delta,
                ArrowRight:current+delta,ArrowUp:current+delta,
                Home:.12,End:.88})[event.key];
            if (next === undefined) return;
            event.preventDefault();
            onStart();
            onSplit(Math.max(.12,Math.min(.88,next)));
            onStop();
        }
        handle.addEventListener('pointerdown',down);
        handle.addEventListener('pointermove',move);
        handle.addEventListener('pointerup',stop);
        handle.addEventListener('pointercancel',stop);
        handle.addEventListener('lostpointercapture',stop);
        handle.addEventListener('keydown',keydown);
        function dispose() {
            if (frame !== null) cancelAnimationFrame(frame);
            pointer = frame = pending = null;
            handle.removeEventListener('pointerdown',down);
            handle.removeEventListener('pointermove',move);
            handle.removeEventListener('pointerup',stop);
            handle.removeEventListener('pointercancel',stop);
            handle.removeEventListener('lostpointercapture',stop);
            handle.removeEventListener('keydown',keydown);
        }
        return {dispose};
    }
    return {create};
})();
globalThis.TexasCompareDivider=TexasCompareDivider;
