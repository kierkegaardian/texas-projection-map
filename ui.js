// ui.js

/* global */

window.TexasUI = (function() {
    function updateLegend(info) {
        const legend = document.getElementById("legend");
        const title = document.getElementById("legend-title");
        const bar = document.getElementById("legend-bar");
        const minLabel = document.getElementById("legend-min");
        const maxLabel = document.getElementById("legend-max");
        const note = document.getElementById("legend-note");
        if (!info) {
            legend.classList.add("hidden");
            if (note) note.classList.add("hidden");
            return;
        }
        legend.classList.remove("hidden");
        if (note) note.classList.remove("hidden");
        title.textContent = info.label;
        const format = info.format || ((v) => v.toFixed(2));
        const minText = format(info.min);
        const maxText = format(info.max);
        minLabel.textContent = info.suffix ? `${minText} ${info.suffix}` : minText;
        maxLabel.textContent = info.suffix ? `${maxText} ${info.suffix}` : maxText;
        const stops = 7;
        const colors = [];
        for (let i = 0; i < stops; i++) {
            const t = i / (stops - 1);
            const value = info.min + t * (info.max - info.min);
            colors.push(info.scale(value));
        }
        bar.style.background = `linear-gradient(90deg, ${colors.join(",")})`;
    }

    function syncDistortionLabels(options) {
        document.getElementById("warp-strength-value").textContent = options.warpStrength.toFixed(2);
        document.getElementById("radial-exponent-value").textContent = options.radialExponent.toFixed(2);
        document.getElementById("mesh-segments-value").textContent = options.meshSegments.toFixed(0);
        document.getElementById("pole-lat-value").textContent = options.poleLat.toFixed(0);
        document.getElementById("pole-lon-value").textContent = options.poleLon.toFixed(0);
        document.getElementById("pole-spin-value").textContent = options.poleSpin.toFixed(0);
    }

    function readDistortionOptions() {
        const projection = document.getElementById("projection-select").value;
        const warpStrength = parseFloat(document.getElementById("warp-strength").value);
        const radialExponent = parseFloat(document.getElementById("radial-exponent").value);
        const warpMode = document.getElementById("warp-mode").value;
        const meshSegments = parseFloat(document.getElementById("mesh-segments").value);
        const poleLat = parseFloat(document.getElementById("pole-lat").value);
        const poleLon = parseFloat(document.getElementById("pole-lon").value);
        const poleSpin = parseFloat(document.getElementById("pole-spin").value);
        const options = {
            baseProjection: projection,
            warpStrength,
            radialExponent,
            warpMode,
            meshSegments,
            poleLat,
            poleLon,
            poleSpin
        };
        syncDistortionLabels(options);
        return options;
    }

    function bindDistortionControls(onChange) {
        const minPreviewMs = 32;
        let pendingOptions = null;
        let lastPreviewAt = 0;
        let frameId = null;
        let lastCommittedSignature = "";
        let previewSinceCommit = false;

        const nowMs = () => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());
        const signatureFor = (options) => JSON.stringify(options);
        const cancelPreview = () => {
            pendingOptions = null;
            if (frameId) cancelAnimationFrame(frameId);
            frameId = null;
        };

        const emitPreview = () => {
            frameId = null;
            if (!pendingOptions) return;
            const elapsed = nowMs() - lastPreviewAt;
            if (elapsed < minPreviewMs) {
                frameId = requestAnimationFrame(emitPreview);
                return;
            }
            const options = pendingOptions;
            pendingOptions = null;
            lastPreviewAt = nowMs();
            previewSinceCommit = true;
            onChange(options, "preview");
        };

        const schedulePreview = () => {
            pendingOptions = readDistortionOptions();
            if (frameId) return;
            frameId = requestAnimationFrame(emitPreview);
        };

        const commit = () => {
            const options = readDistortionOptions();
            const signature = signatureFor(options);
            cancelPreview();
            if (signature === lastCommittedSignature && !previewSinceCommit) return;
            previewSinceCommit = false;
            lastCommittedSignature = signature;
            onChange(options, "commit");
        };

        [
            "projection-select",
            "warp-strength",
            "radial-exponent",
            "warp-mode",
            "mesh-segments",
            "pole-lat",
            "pole-lon",
            "pole-spin"
        ].forEach((id) => {
            const el = document.getElementById(id);
            if (!el) return;
            const eventName = id === "projection-select" || id === "warp-mode" ? "change" : "input";
            if (eventName === "input") {
                el.addEventListener("input", schedulePreview);
                el.addEventListener("change", commit);
                el.addEventListener("pointerup", commit);
                el.addEventListener("pointercancel", commit);
            } else {
                el.addEventListener("change", commit);
            }
        });
        const initialOptions = readDistortionOptions();
        lastCommittedSignature = signatureFor(initialOptions);
        onChange(initialOptions, "commit");
    }

    return {
        updateLegend,
        readDistortionOptions,
        bindDistortionControls
    };
})();
