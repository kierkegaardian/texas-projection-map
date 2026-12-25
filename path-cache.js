// @ts-check

/**
 * Cache SVG outlines until projection geometry changes. D3 zoom transforms the
 * containing group, so panning, zooming and recoloring can reuse these strings.
 * Invalidate the changed path after mutating its projection, including previews.
 * Fresh projection/path objects have independent caches; clear() resets all paths.
 */
var TexasPathCache = (() => {
    /** @typedef {(feature: object) => string | null} Path */

    function create() {
        /** @type {WeakMap<Path, Path>} */
        let paths = new WeakMap();

        /** @param {Path} path @returns {Path} */
        function get(path) {
            const existing = paths.get(path);
            if (existing) return existing;
            /** @type {WeakMap<object, string | null>} */
            const outlines = new WeakMap();
            /** @type {Path} */
            const cached = (feature) => {
                if (outlines.has(feature)) return outlines.get(feature) ?? null;
                const outline = path(feature);
                outlines.set(feature, outline);
                return outline;
            };
            paths.set(path, cached);
            return cached;
        }

        function clear() {
            paths = new WeakMap();
        }

        /** @param {Path} path @param {object[]} features @param {(string|null)[]} values */
        function seed(path, features, values) {
            if (features.length !== values.length) throw new Error("Projection result does not match its dataset.");
            const outlines = new WeakMap(features.map((feature, index) => [feature, values[index]]));
            paths.set(path, feature => outlines.has(feature) ? outlines.get(feature) ?? null : path(feature));
        }

        /** @param {Path} path */
        function invalidate(path) { paths.delete(path); }

        return { get, clear, seed, invalidate };
    }

    /**
     * Retain one SVG layer's published geometry. Pass a cached path from get(),
     * whose identity changes on invalidate/seed, and an immutable feature array.
     * The owner must clear the binding if it replaces or edits the layer nodes.
     * Appearance and visibility changes do not invalidate this geometry binding.
     */
    function createBinding() {
        /** @type {{path:Path,features:readonly object[]}|null} */
        let published = null;
        function clear() { published = null; }
        /** @param {Path} path @param {readonly object[]} features
         * @param {(path:Path,features:readonly object[])=>void} publish */
        function render(path, features, publish) {
            if (published?.path === path && published.features === features) return false;
            // A throwing publisher may have changed some nodes; never reuse it.
            clear();
            publish(path, features);
            published = {path, features};
            return true;
        }
        return {render, clear};
    }

    return { create, createBinding };
})();
window.TexasPathCache = TexasPathCache;
