// @ts-check

window.TexasLearningProfileUI = (function() {
    /**
     * @typedef {Object} ProfileSummary
     * @property {string} id
     * @property {string} name
     */
    /**
     * @typedef {Object} ProfileManager
     * @property {() => ProfileSummary[]} listProfiles
     * @property {() => string} getActiveProfileId
     * @property {(profileId: string) => {name: string}} switchProfile
     * @property {(name: string) => ProfileSummary} createProfile
     * @property {(profileId: string, name: string) => ProfileSummary} renameProfile
     * @property {(profileId: string) => {name: string, activeProfileId: string}} deleteProfile
     */

    /**
     * @param {{
     *   manager: ProfileManager,
     *   selectEl: HTMLSelectElement,
     *   createToggleEl: HTMLButtonElement,
     *   renameToggleEl: HTMLButtonElement,
     *   deleteToggleEl: HTMLButtonElement,
     *   formEl: HTMLFormElement,
     *   formLabelEl: HTMLLabelElement,
     *   nameEl: HTMLInputElement,
     *   submitEl: HTMLButtonElement,
     *   formCancelEl: HTMLButtonElement,
     *   deleteConfirmEl: HTMLElement,
     *   deleteMessageEl: HTMLElement,
     *   deleteSubmitEl: HTMLButtonElement,
     *   deleteCancelEl: HTMLButtonElement,
     *   statusEl: HTMLElement,
     *   onBeforeChange?: () => void,
     *   onChange?: (learnerChanged: boolean) => void
     * }} options
     */
    function init(options) {
        const requiredElements = {
            selectEl: options.selectEl,
            createToggleEl: options.createToggleEl,
            renameToggleEl: options.renameToggleEl,
            deleteToggleEl: options.deleteToggleEl,
            formEl: options.formEl,
            formLabelEl: options.formLabelEl,
            nameEl: options.nameEl,
            submitEl: options.submitEl,
            formCancelEl: options.formCancelEl,
            deleteConfirmEl: options.deleteConfirmEl,
            deleteMessageEl: options.deleteMessageEl,
            deleteSubmitEl: options.deleteSubmitEl,
            deleteCancelEl: options.deleteCancelEl,
            statusEl: options.statusEl
        };
        const missingElements = Object.entries(requiredElements)
            .filter(([, element]) => !element)
            .map(([name]) => name);
        if (missingElements.length) {
            throw new Error(`Missing learner profile controls: ${missingElements.join(", ")}`);
        }
        const manager = options.manager;
        let formMode = "";
        /** @type {HTMLButtonElement|null} */
        let dialogTrigger = null;

        function setStatus(message) {
            options.statusEl.textContent = message || "";
        }

        function getActiveSummary() {
            const activeId = manager.getActiveProfileId();
            return manager.listProfiles().find((profile) => profile.id === activeId) || null;
        }

        /** @param {boolean} [restoreFocus] */
        function closeDialogs(restoreFocus = false) {
            const focusTarget = dialogTrigger && !dialogTrigger.disabled
                ? dialogTrigger
                : options.selectEl;
            formMode = "";
            dialogTrigger = null;
            options.formEl.hidden = true;
            options.deleteConfirmEl.hidden = true;
            options.createToggleEl.setAttribute("aria-expanded", "false");
            options.renameToggleEl.setAttribute("aria-expanded", "false");
            options.deleteToggleEl.setAttribute("aria-expanded", "false");
            options.nameEl.value = "";
            if (restoreFocus) focusTarget.focus();
        }

        function render() {
            const profiles = manager.listProfiles();
            const profileOptions = profiles.map((profile) => {
                const option = document.createElement("option");
                option.value = profile.id;
                option.textContent = profile.name;
                return option;
            });
            options.selectEl.replaceChildren(...profileOptions);
            options.selectEl.value = manager.getActiveProfileId();
            options.deleteToggleEl.disabled = profiles.length === 1;
            options.deleteToggleEl.title = profiles.length === 1 ? "Keep at least one learner profile." : "";
        }

        /** @param {"create"|"rename"} mode */
        function showForm(mode) {
            const active = getActiveSummary();
            closeDialogs();
            formMode = mode;
            dialogTrigger = mode === "create" ? options.createToggleEl : options.renameToggleEl;
            options.formEl.hidden = false;
            options.formLabelEl.textContent = mode === "create" ? "Learner name" : "New learner name";
            options.submitEl.textContent = mode === "create" ? "Create" : "Save name";
            options.createToggleEl.setAttribute("aria-expanded", String(mode === "create"));
            options.renameToggleEl.setAttribute("aria-expanded", String(mode === "rename"));
            options.nameEl.value = mode === "rename" && active ? active.name : "";
            const focusName = () => {
                if (formMode !== mode || options.formEl.hidden) return;
                options.nameEl.focus();
                options.nameEl.select();
            };
            if (typeof requestAnimationFrame === "function") requestAnimationFrame(focusName);
            else focusName();
        }

        function showDeleteConfirmation() {
            const active = getActiveSummary();
            if (!active || manager.listProfiles().length === 1) return;
            closeDialogs();
            dialogTrigger = options.deleteToggleEl;
            options.deleteConfirmEl.hidden = false;
            options.deleteToggleEl.setAttribute("aria-expanded", "true");
            options.deleteMessageEl.textContent = `Delete ${active.name} and all of this learner's progress and notebook entries?`;
            options.deleteSubmitEl.focus();
        }

        /**
         * @param {() => string} action
         * @param {boolean} learnerChanged
         */
        function applyAction(action, learnerChanged) {
            if (typeof options.onBeforeChange === "function") options.onBeforeChange();
            try {
                const message = action();
                render();
                closeDialogs(true);
                setStatus(message);
                if (typeof options.onChange === "function") options.onChange(learnerChanged);
            } catch (error) {
                render();
                setStatus(error instanceof Error ? error.message : "Unable to update learner profiles.");
            }
        }

        options.selectEl.addEventListener("change", () => {
            const profileId = options.selectEl.value;
            applyAction(() => {
                const profile = manager.switchProfile(profileId);
                return `Switched to ${profile.name}.`;
            }, true);
        });
        options.createToggleEl.addEventListener("click", () => {
            if (formMode === "create" && !options.formEl.hidden) closeDialogs(true);
            else showForm("create");
        });
        options.renameToggleEl.addEventListener("click", () => {
            if (formMode === "rename" && !options.formEl.hidden) closeDialogs(true);
            else showForm("rename");
        });
        options.deleteToggleEl.addEventListener("click", () => {
            if (!options.deleteConfirmEl.hidden) closeDialogs(true);
            else showDeleteConfirmation();
        });
        options.formCancelEl.addEventListener("click", () => {
            closeDialogs(true);
            setStatus("");
        });
        options.deleteCancelEl.addEventListener("click", () => {
            closeDialogs(true);
            setStatus("");
        });
        options.formEl.addEventListener("submit", (event) => {
            event.preventDefault();
            const name = options.nameEl.value;
            if (formMode === "create") {
                applyAction(() => {
                    const profile = manager.createProfile(name);
                    return `Created ${profile.name}.`;
                }, true);
                return;
            }
            if (formMode === "rename") {
                applyAction(() => {
                    const profile = manager.renameProfile(manager.getActiveProfileId(), name);
                    return `Renamed learner to ${profile.name}.`;
                }, false);
            }
        });
        options.deleteSubmitEl.addEventListener("click", () => {
            applyAction(() => {
                const deleted = manager.deleteProfile(manager.getActiveProfileId());
                return `Deleted ${deleted.name}.`;
            }, true);
        });

        render();
        closeDialogs();
        return { render, closeDialogs, setStatus };
    }

    return { init };
})();
