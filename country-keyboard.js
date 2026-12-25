// @ts-check

/** A single tab stop for the map's country paths; arrow keys browse its visible paths. */
var TexasCountryKeyboard = (() => {
    /** @typedef {SVGPathElement & {__data__?:{properties?:{name?:string}}}} CountryPath */
    /** @param {CountryPath[]} paths @param {(path:CountryPath)=>void} onActivate */
    function create(paths,onActivate) {
        let active = 0;
        /** @param {CountryPath} path */
        const hasGeometry = path => !!path.getAttribute('d');
        function refresh() {
            const selectable = paths.filter(hasGeometry);
            if (selectable.length && !hasGeometry(paths[active])) active = paths.indexOf(selectable[0]);
            paths.forEach((path,index) => {
                path.setAttribute('role','button');
                path.setAttribute('aria-label',`Select ${path.__data__?.properties?.name || 'country'} on map`);
                path.setAttribute('tabindex',index === active ? '0' : '-1');
            });
        }
        /** @param {FocusEvent} event */
        function focus(event) {
            const index = paths.indexOf(/** @type {CountryPath} */ (event.currentTarget));
            if (index >= 0) {active = index;refresh();}
        }
        /** @param {KeyboardEvent} event */
        function keydown(event) {
            const path = /** @type {CountryPath} */ (event.currentTarget);
            const candidates = paths.filter(hasGeometry);
            if (!candidates.length) return;
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onActivate(path);
                return;
            }
            let index = candidates.indexOf(path);
            if (index < 0) index = 0;
            if (event.key === 'ArrowRight' || event.key === 'ArrowDown') index = (index + 1) % candidates.length;
            else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') index = (index - 1 + candidates.length) % candidates.length;
            else if (event.key === 'Home') index = 0;
            else if (event.key === 'End') index = candidates.length - 1;
            else return;
            event.preventDefault();
            active = paths.indexOf(candidates[index]);
            refresh();
            candidates[index].focus();
        }
        paths.forEach(path => {path.addEventListener('focus',focus);path.addEventListener('keydown',keydown);});
        refresh();
        /** @param {unknown} feature */
        function setSelected(feature) {
            paths.forEach(path => path.setAttribute('aria-pressed',String(path.__data__ === feature)));
        }
        function dispose() {
            paths.forEach(path => {path.removeEventListener('focus',focus);path.removeEventListener('keydown',keydown);});
        }
        return {refresh,setSelected,dispose};
    }
    return {create};
})();
globalThis.TexasCountryKeyboard = TexasCountryKeyboard;
