// @ts-check

window.TexasLearningWorksheetShare = (function() {
    const CACHE_DIRECTORY = "CACHE";
    const UTF8_ENCODING = "utf8";
    const WORKSHEET_PATH = "field-notebook-worksheet.html";

    /** @typedef {{ uri: string }} WriteFileResult */
    /** @typedef {{ writeFile: (options: {
     * path: string,
     * data: string,
     * directory: string,
     * encoding: string
     * }) => Promise<WriteFileResult> }} FilesystemPlugin */
    /** @typedef {{ share: (options: {
     * title: string,
     * text: string,
     * files: string[],
     * dialogTitle: string
     * }) => Promise<unknown> }} SharePlugin */
    /** @typedef {{ Filesystem: FilesystemPlugin, Share: SharePlugin }} NativePlugins */
    /** @typedef {{
     * actions: HTMLElement,
     * status: HTMLElement,
     * preview: HTMLElement,
     * render: () => void
     * }} MountOptions */

    const PRINT_CSS = `
        @page { margin: 12mm; }
        * { box-sizing: border-box; }
        body {
            margin: 0;
            padding: 24px;
            background: #f4f0e5;
            color: #172033;
            font-family: Arial, sans-serif;
        }
        .worksheet-page {
            overflow-wrap: anywhere;
            width: min(100%, 210mm);
            margin: 0 auto;
            padding: 14mm;
            background: #fff;
        }
        .worksheet-title { margin: 0 0 10px; font-size: 24px; }
        .worksheet-meta {
            display: flex;
            justify-content: space-between;
            gap: 16px;
            margin-bottom: 18px;
            font-size: 14px;
        }
        .worksheet-entry {
            break-inside: avoid;
            margin: 0 0 20px;
            padding-top: 12px;
            border-top: 1px solid #8b93a1;
        }
        .worksheet-entry-heading { margin: 0 0 8px; font-size: 18px; }
        .worksheet-context { margin: 0 0 12px; padding-left: 22px; }
        .worksheet-prompt { margin-top: 12px; font-weight: 700; }
        .worksheet-answer-line {
            height: 22px;
            border-bottom: 1px solid #596273;
        }
        .worksheet-saved-note { margin-top: 12px; }
        @media print {
            body { padding: 0; background: #fff; }
            .worksheet-page { width: auto; padding: 0; }
        }
    `;

    /** @returns {NativePlugins|null} */
    function getNativePlugins() {
        const capacitor = /** @type {any} */ (window.Capacitor);
        if (!capacitor || capacitor.getPlatform?.() !== "android") return null;
        const filesystem = capacitor.Plugins?.Filesystem;
        const share = capacitor.Plugins?.Share;
        if (typeof filesystem?.writeFile !== "function" || typeof share?.share !== "function") return null;
        return { Filesystem: filesystem, Share: share };
    }

    /** @param {HTMLElement} preview */
    function buildPrintableHtml(preview) {
        if (!(preview instanceof HTMLElement)) throw new Error("Worksheet export requires a rendered preview.");
        return [
            "<!doctype html>",
            '<html lang="en"><head><meta charset="UTF-8">',
            '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
            "<title>Field Notebook Worksheet</title>",
            `<style>${PRINT_CSS}</style></head><body>`,
            preview.outerHTML,
            "</body></html>"
        ].join("");
    }

    /** @param {string} html @param {NativePlugins} plugins */
    async function shareHtml(html, plugins) {
        const written = await plugins.Filesystem.writeFile({
            path: WORKSHEET_PATH,
            data: html,
            directory: CACHE_DIRECTORY,
            encoding: UTF8_ENCODING
        });
        if (!written || typeof written.uri !== "string" || !written.uri) {
            throw new Error("Capacitor Filesystem did not return a worksheet URI.");
        }
        await plugins.Share.share({
            title: "Field Notebook Worksheet",
            text: "Open this offline worksheet in a browser to print or save it as PDF.",
            files: [written.uri],
            dialogTitle: "Share Field Notebook Worksheet"
        });
    }

    /** @param {MountOptions} options */
    function mount(options) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = "Export / Share Worksheet";
        const plugins = getNativePlugins();
        button.disabled = !plugins;
        options.status.textContent = plugins
            ? "Export an offline HTML worksheet to Android's share sheet. Open it in a browser to print or save as PDF."
            : "Preview is available offline, but worksheet sharing is unavailable in this Android build.";
        options.actions.appendChild(button);

        if (plugins) {
            button.addEventListener("click", async () => {
                button.disabled = true;
                options.status.textContent = "Preparing the offline worksheet…";
                try {
                    options.render();
                    await shareHtml(buildPrintableHtml(options.preview), plugins);
                    options.status.textContent = "Android's share sheet opened with the worksheet file.";
                } catch (error) {
                    console.error("Worksheet export failed.", error);
                    options.status.textContent = "Could not export the worksheet. The offline preview is still available.";
                } finally {
                    button.disabled = false;
                }
            });
        }
        return button;
    }

    return { buildPrintableHtml, mount };
})();
