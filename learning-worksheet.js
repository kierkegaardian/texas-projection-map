// @ts-check

window.TexasLearningWorksheet = (function() {
    /** @typedef {Record<string, unknown>} NotebookEntry */
    /** @typedef {{ learnerName: string, entries: NotebookEntry[] }} WorksheetSnapshot */
    /**
     * @typedef {Object} WorksheetOptions
     * @property {HTMLButtonElement} openButton
     * @property {() => WorksheetSnapshot} getSnapshot
     * @property {Array<{ id?: unknown, title?: unknown }>} [lessons]
     * @property {boolean} [canPrint]
     * @property {() => void} [onPrint]
     * @property {{ mount: (options: {
     * actions: HTMLElement,
     * status: HTMLElement,
     * preview: HTMLElement,
     * render: () => void
     * }) => unknown }|null} [shareAdapter]
     */

    /** @type {{
     * openButton: HTMLButtonElement|null,
     * getSnapshot: (() => WorksheetSnapshot)|null,
     * lessonTitles: Map<string, string>,
     * modal: HTMLDivElement|null,
     * modeSelect: HTMLSelectElement|null,
     * blankLabels: HTMLInputElement|null,
     * includePrompts: HTMLInputElement|null,
     * preview: HTMLElement|null,
     * previousFocus: HTMLElement|null,
     * canPrint: boolean,
     * onPrint: (() => void)|null,
     * shareAdapter: WorksheetOptions["shareAdapter"],
     * isOpen: boolean
     * }} */
    const state = {
        openButton: null,
        getSnapshot: null,
        lessonTitles: new Map(),
        modal: null,
        modeSelect: null,
        blankLabels: null,
        includePrompts: null,
        preview: null,
        previousFocus: null,
        canPrint: false,
        onPrint: null,
        shareAdapter: null,
        isOpen: false
    };

    /** @param {unknown} value */
    function cleanText(value) {
        return typeof value === "string" ? value.trim() : "";
    }

    /** @param {string} tag @param {string} className @param {string} [text] */
    function createElement(tag, className, text = "") {
        const element = document.createElement(tag);
        if (className) element.className = className;
        if (text) element.textContent = text;
        return element;
    }

    /** @param {NotebookEntry} entry */
    function contextItems(entry) {
        const items = [];
        const containerName = cleanText(entry.containerName);
        const county = cleanText(entry.texasCounty);
        const lessonId = cleanText(entry.lessonId);
        if (containerName) items.push(`Container: ${containerName}`);
        if (county) items.push(`Texas county: ${county}`);
        if (lessonId && state.lessonTitles.has(lessonId)) {
            items.push(`Lesson: ${state.lessonTitles.get(lessonId)}`);
        }
        if (typeof entry.lat === "number" && Number.isFinite(entry.lat)
            && typeof entry.lon === "number" && Number.isFinite(entry.lon)) {
            items.push(`Coordinates: ${entry.lat.toFixed(2)}, ${entry.lon.toFixed(2)}`);
        }
        return items;
    }

    function appendPrompts(container) {
        [
            "What do you notice about this place?",
            "How did the map change what you noticed?"
        ].forEach((prompt) => {
            container.appendChild(createElement("div", "worksheet-prompt", prompt));
            container.appendChild(createElement("div", "worksheet-answer-line"));
            container.appendChild(createElement("div", "worksheet-answer-line"));
        });
    }

    /** @param {NotebookEntry} entry @param {number} index @param {boolean} answerKey */
    function buildEntry(entry, index, answerKey) {
        const section = createElement("section", "worksheet-entry");
        const heading = createElement("h2", "worksheet-entry-heading");
        const placeLabel = TexasPlaceLabels.display(entry);
        const blankLabel = !answerKey && !!state.blankLabels?.checked;
        heading.textContent = blankLabel ? `${index + 1}. Place: ____________________` : `${index + 1}. ${placeLabel}`;
        section.appendChild(heading);

        const context = contextItems(entry);
        if (context.length) {
            const list = createElement("ul", "worksheet-context");
            context.forEach((item) => list.appendChild(createElement("li", "", item)));
            section.appendChild(list);
        }
        if (state.includePrompts?.checked) appendPrompts(section);
        if (answerKey) {
            const note = cleanText(entry.note) || "No note was saved.";
            const answer = createElement("div", "worksheet-saved-note");
            answer.appendChild(createElement("strong", "", "Saved note: "));
            answer.appendChild(document.createTextNode(note));
            section.appendChild(answer);
        }
        return section;
    }

    function readSnapshot() {
        if (!state.getSnapshot) return { learnerName: "Learner", entries: [] };
        const source = state.getSnapshot();
        const entries = Array.isArray(source?.entries)
            ? source.entries.filter((entry) => !!entry && typeof entry === "object" && !Array.isArray(entry)).slice(0, 10)
            : [];
        return {
            learnerName: cleanText(source?.learnerName) || "Learner",
            entries: /** @type {NotebookEntry[]} */ (entries)
        };
    }

    function render() {
        if (!state.preview || !state.modeSelect || !state.blankLabels) return;
        const snapshot = readSnapshot();
        const answerKey = state.modeSelect.value === "answer-key";
        state.blankLabels.disabled = answerKey;
        state.preview.textContent = "";
        state.preview.appendChild(createElement(
            "h1",
            "worksheet-title",
            answerKey ? "Field Notebook Worksheet — Answer Key" : "Field Notebook Worksheet"
        ));
        const meta = createElement("div", "worksheet-meta");
        meta.appendChild(createElement("span", "", `Learner: ${snapshot.learnerName}`));
        meta.appendChild(createElement("span", "", "Date: ____________________"));
        state.preview.appendChild(meta);
        snapshot.entries.forEach((entry, index) => state.preview?.appendChild(buildEntry(entry, index, answerKey)));
    }

    function close() {
        if (!state.modal) return;
        const restoreFocus = state.previousFocus;
        state.isOpen = false;
        state.modal.classList.add("hidden");
        state.modal.setAttribute("aria-hidden", "true");
        document.body.classList.remove("worksheet-preview-open");
        if (state.preview) state.preview.textContent = "";
        state.previousFocus = null;
        if (restoreFocus?.isConnected) restoreFocus.focus();
    }

    function open() {
        if (!state.modal || !state.modeSelect || !state.blankLabels || !state.includePrompts) return;
        if (!readSnapshot().entries.length) {
            if (state.openButton) state.openButton.disabled = true;
            return;
        }
        state.previousFocus = state.openButton;
        state.modeSelect.value = "student";
        state.blankLabels.checked = true;
        state.includePrompts.checked = true;
        render();
        state.isOpen = true;
        state.modal.classList.remove("hidden");
        state.modal.setAttribute("aria-hidden", "false");
        document.body.classList.add("worksheet-preview-open");
        state.modeSelect.focus();
    }

    /** @param {KeyboardEvent} event */
    function handleModalKeydown(event) {
        if (!state.isOpen || !state.modal) return;
        if (event.key === "Escape") {
            event.preventDefault();
            event.stopImmediatePropagation();
            close();
            return;
        }
        if (event.key !== "Tab") return;
        const focusable = Array.from(state.modal.querySelectorAll("button:not([disabled]), select:not([disabled]), input:not([disabled])"));
        if (!focusable.length) return;
        const first = /** @type {HTMLElement} */ (focusable[0]);
        const last = /** @type {HTMLElement} */ (focusable[focusable.length - 1]);
        if (!state.modal.contains(document.activeElement)) {
            event.preventDefault();
            first.focus();
            return;
        }
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    }

    function buildModal() {
        const modal = createElement("div", "modal hidden");
        modal.id = "notebook-worksheet-modal";
        modal.setAttribute("aria-hidden", "true");
        const backdrop = createElement("div", "modal-backdrop");
        const panel = createElement("div", "modal-panel worksheet-modal-panel");
        panel.setAttribute("role", "dialog");
        panel.setAttribute("aria-modal", "true");
        panel.setAttribute("aria-labelledby", "notebook-worksheet-title");

        const header = createElement("div", "modal-header worksheet-screen-only");
        const title = createElement("div", "modal-title", "Printable Field Notebook");
        title.id = "notebook-worksheet-title";
        const closeButton = /** @type {HTMLButtonElement} */ (createElement("button", "secondary modal-close", "Close"));
        closeButton.type = "button";
        header.append(title, closeButton);

        const controls = createElement("div", "worksheet-controls worksheet-screen-only");
        const modeLabel = createElement("label", "worksheet-control");
        modeLabel.appendChild(createElement("span", "", "Worksheet mode"));
        const modeSelect = document.createElement("select");
        modeSelect.id = "notebook-worksheet-mode";
        modeLabel.htmlFor = modeSelect.id;
        modeSelect.append(new Option("Student", "student"), new Option("Answer Key", "answer-key"));
        modeLabel.appendChild(modeSelect);
        const blankLabel = createElement("label", "worksheet-checkbox", "Blank place labels");
        const blankLabels = document.createElement("input");
        blankLabels.type = "checkbox";
        blankLabels.id = "notebook-worksheet-blank-labels";
        blankLabel.htmlFor = blankLabels.id;
        blankLabel.prepend(blankLabels);
        const promptLabel = createElement("label", "worksheet-checkbox", "Include writing prompts");
        const includePrompts = document.createElement("input");
        includePrompts.type = "checkbox";
        includePrompts.id = "notebook-worksheet-prompts";
        promptLabel.htmlFor = includePrompts.id;
        promptLabel.prepend(includePrompts);
        controls.append(modeLabel, blankLabel, promptLabel);

        const previewShell = createElement("div", "worksheet-preview-shell");
        const preview = createElement("article", "worksheet-page");
        previewShell.appendChild(preview);
        const status = createElement("div", "worksheet-print-status worksheet-screen-only");
        status.setAttribute("role", "status");
        status.textContent = state.canPrint
            ? "Use your browser's print dialog to print or save as PDF."
            : "Preview is available offline. Direct printing is not available in the Android app.";
        const actions = createElement("div", "worksheet-actions worksheet-screen-only");
        const printButton = /** @type {HTMLButtonElement} */ (createElement("button", "", "Print / Save PDF"));
        printButton.type = "button";
        printButton.disabled = !state.canPrint;
        actions.appendChild(printButton);
        if (state.shareAdapter && typeof state.shareAdapter.mount === "function") {
            state.shareAdapter.mount({ actions, status, preview, render });
        }
        panel.append(header, controls, previewShell, status, actions);
        modal.append(backdrop, panel);
        document.body.appendChild(modal);

        state.modal = modal;
        state.modeSelect = modeSelect;
        state.blankLabels = blankLabels;
        state.includePrompts = includePrompts;
        state.preview = preview;
        backdrop.addEventListener("click", close);
        closeButton.addEventListener("click", close);
        [modeSelect, blankLabels, includePrompts].forEach((control) => control.addEventListener("change", render));
        printButton.addEventListener("click", () => {
            if (!state.canPrint || !state.onPrint) return;
            render();
            state.onPrint();
        });
    }

    /** @param {WorksheetOptions} options */
    function init(options) {
        if (!(options.openButton instanceof HTMLButtonElement)) throw new Error("Worksheet preview requires an open button.");
        if (typeof options.getSnapshot !== "function") throw new Error("Worksheet preview requires an active learner snapshot.");
        if (state.openButton) state.openButton.removeEventListener("click", open);
        window.removeEventListener("keydown", handleModalKeydown);
        if (state.modal) state.modal.remove();
        document.body.classList.remove("worksheet-preview-open");
        state.isOpen = false;
        state.previousFocus = null;
        state.openButton = options.openButton;
        state.getSnapshot = options.getSnapshot;
        state.lessonTitles = new Map((Array.isArray(options.lessons) ? options.lessons : [])
            .filter((lesson) => typeof lesson.id === "string" && typeof lesson.title === "string")
            .map((lesson) => [String(lesson.id), String(lesson.title)]));
        state.canPrint = options.canPrint !== false && typeof options.onPrint === "function";
        state.onPrint = typeof options.onPrint === "function" ? options.onPrint : null;
        state.shareAdapter = options.shareAdapter || null;
        buildModal();
        state.openButton.addEventListener("click", open);
        window.addEventListener("keydown", handleModalKeydown);
    }

    return { init, open, close, isOpen: () => state.isOpen };
})();
