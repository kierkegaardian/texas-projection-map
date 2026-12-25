// @ts-check

var TexasHelpTips = (() => {
    /** @param {Document} doc */
    function init(doc) {
        const tips = Array.from(doc.querySelectorAll('.help-tip'));
        /** @type {HTMLElement|null} */ let open = null;
        function close() {
            if (!open) return;
            open.classList.remove('is-open');
            open.setAttribute('aria-expanded','false');
            open = null;
        }
        /** @param {HTMLElement} tip */
        function toggle(tip) {
            const wasOpen = open === tip;
            close();
            if (wasOpen) return;
            open = tip;
            tip.classList.add('is-open');
            tip.setAttribute('aria-expanded','true');
        }
        for (const element of tips) {
            if (!(element instanceof HTMLElement)) continue;
            const control = element.closest('label')?.querySelector('input,select,textarea');
            if (control && !control.hasAttribute('aria-label')) {
                control.setAttribute('aria-label',element.textContent?.trim() || 'Map control');
            }
            element.setAttribute('role','button');
            element.tabIndex = 0;
            element.setAttribute('aria-expanded','false');
            element.setAttribute('aria-label',`${element.textContent?.trim() || 'Map control'} help. ${element.dataset.tip || ''}`);
            element.addEventListener('click',event=>{
                event.preventDefault();event.stopPropagation();toggle(element);
            });
            element.addEventListener('keydown',event=>{
                if (event.key === 'Escape') {event.preventDefault();close();return;}
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();event.stopPropagation();toggle(element);
            });
        }
        doc.addEventListener('pointerdown',event=>{
            if (open && !open.contains(/** @type {Node} */ (event.target))) close();
        });
        doc.addEventListener('keydown',event=>{if (event.key === 'Escape') close();});
        return {close};
    }
    return {init};
})();
globalThis.TexasHelpTips = TexasHelpTips;
