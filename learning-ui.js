window.TexasLearningUI = (function() {
    const state = {
        lessons: [],
        lessonById: new Map(),
        pinnedContext: null,
        profile: null,
        profileManager: null,
        profileControls: null,
        els: {},
        onApplyPreset: null,
        onRestoreNotebookEntry: null,
        onLessonChange: null,
        onLearnerChange: null,
        onNotebookChange: null,
        onStartNotebookQuiz: null
    };

    function escapeHtml(value) {
        return String(value || "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function writeStore() {
        if (!state.profileManager || !state.profile) return;
        state.profileManager.saveActiveProfile(state.profile);
    }

    function loadActiveProfile() {
        if (!state.profileManager) return;
        const next = state.profileManager.getActiveProfile();
        state.profile = {
            ...(next.lessonStepProgress ? { lessonStepProgress: next.lessonStepProgress } : {}),
            name: next.name,
            createdAt: next.createdAt,
            completedLessonIds: Array.isArray(next.completedLessonIds) ? next.completedLessonIds.slice() : [],
            activeLessonId: typeof next.activeLessonId === "string" ? next.activeLessonId : null,
            notebookEntries: Array.isArray(next.notebookEntries) ? next.notebookEntries.slice(0, 10) : [],
            bestQuizStreak: Number.isFinite(next.bestQuizStreak) ? next.bestQuizStreak : 0,
            lastOpenedAt: next.lastOpenedAt || ""
        };
        state.profile.lastOpenedAt = new Date().toISOString();
        writeStore();
    }

    function notifyLearnerChange() {
        if (!state.profile || typeof state.onLearnerChange !== "function") return;
        state.onLearnerChange({ name: state.profile.name, bestQuizStreak: state.profile.bestQuizStreak });
    }

    function getQuizzableNotebookEntries() {
        if (!state.profile) return [];
        return state.profile.notebookEntries.filter((entry) => (
            entry && Number.isFinite(entry.lat) && Number.isFinite(entry.lon)
        )).map((entry) => ({ ...entry }));
    }

    function notifyNotebookChange() {
        if (typeof state.onNotebookChange !== "function") return;
        state.onNotebookChange(getQuizzableNotebookEntries());
    }

    /** @param {boolean} learnerChanged */
    function finishProfileChange(learnerChanged) {
        loadActiveProfile();
        if (learnerChanged) {
            state.pinnedContext = null;
            if (state.els.notebookInput) state.els.notebookInput.value = "";
        }
        render();
        if (!learnerChanged) return;
        notifyNotebookChange();
        notifyLearnerChange();
        const lesson = getActiveLesson();
        if (typeof state.onApplyPreset === "function") state.onApplyPreset(lesson);
    }

    function getLessonById(id) {
        return id ? (state.lessonById.get(id) || null) : null;
    }

    function getActiveLesson() {
        if (!state.profile) return null;
        return getLessonById(state.profile.activeLessonId);
    }

    function getWorksheetSnapshot() {
        if (!state.profile) return { learnerName: "", entries: [] };
        return {
            learnerName: state.profile.name,
            entries: state.profile.notebookEntries.slice(0, 10).map((entry) => ({ ...entry }))
        };
    }

    function getCompletedCount() {
        return state.profile.completedLessonIds.length;
    }

    /** @param {string} lessonId @returns {boolean[]} */
    function getStepState(lessonId) {
        const lesson = getLessonById(lessonId);
        if (!lesson || !state.profile) return [];
        const complete = state.profile.completedLessonIds.includes(lessonId);
        return lesson.steps.map((_, index) => complete || state.profile.lessonStepProgress?.[lessonId]?.[index] === true);
    }

    function isLessonComplete(lessonId) {
        return state.profile.completedLessonIds.includes(lessonId);
    }

    function buildNoticeHtml() {
        const lesson = getActiveLesson();
        if (!lesson) return "";
        const done = getStepState(lesson.id).filter(Boolean).length;
        return [
            `<div class="notice-title">Current Lesson</div>`,
            `<div class="notice-body"><strong>${escapeHtml(lesson.title)}</strong><br>${escapeHtml(lesson.goal)}</div>`,
            `<div class="notice-source">Progress: ${done}/${lesson.steps.length} steps done.</div>`
        ].join("");
    }

    function emitLessonChange() {
        if (!state.profile) return;
        if (typeof state.onLessonChange === "function") {
            state.onLessonChange(getActiveLesson(), buildNoticeHtml());
        }
    }

    function formatNotebookEntry(entry, index) {
        const label = TexasPlaceLabels.display(entry);
        const parts = [];
        if (entry.containerName) parts.push(entry.containerName);
        if (entry.texasCounty) parts.push(entry.texasCounty);
        if (entry.lessonId) {
            const lesson = getLessonById(entry.lessonId);
            if (lesson) parts.push(lesson.title);
        }
        return [
            `<div class="notebook-entry">`,
            `<div class="notebook-entry-title">${escapeHtml(label)}</div>`,
            `<div class="notebook-entry-meta">${escapeHtml(parts.join(" • ") || `${entry.lat?.toFixed?.(2) || "?"}, ${entry.lon?.toFixed?.(2) || "?"}`)}</div>`,
            `<div class="notebook-entry-note">${escapeHtml(entry.note || "No note yet.")}</div>`,
            `<div class="notebook-entry-actions">`,
            `<button type="button" class="secondary" data-action="reopen-notebook" data-entry-index="${index}" aria-label="Reopen ${escapeHtml(label)}">Reopen</button>`,
            `</div>`,
            `</div>`
        ].join("");
    }

    function renderProgress() {
        if (!state.profile || !state.els.progress) return;
        const total = state.lessons.length || 1;
        state.els.progress.innerHTML = `Lessons complete: <strong>${getCompletedCount()}/${total}</strong><br>Best practice streak: <strong>${state.profile.bestQuizStreak}</strong>`;
    }

    function renderCurrentLesson() {
        if (!state.profile || !state.els.current) return;
        const lesson = getActiveLesson();
        const returnButton = state.els.returnButton;
        if (!lesson) {
            state.els.current.classList.add("empty");
            state.els.current.innerHTML = "";
            if (returnButton) returnButton.classList.add("hidden");
            state.els.exitButton?.classList.add("hidden");
            return;
        }

        const stepDone = getStepState(lesson.id);
        const doneCount = stepDone.filter(Boolean).length;
        const allStepsDone = doneCount >= lesson.steps.length;
        state.els.current.classList.remove("empty");
        state.els.current.innerHTML = [
            `<div class="learning-current-card">`,
            `<div class="learning-eyebrow">Current Lesson</div>`,
            `<div class="learning-title">${escapeHtml(lesson.title)}</div>`,
            `<div class="learning-goal">${escapeHtml(lesson.goal)}</div>`,
            `<div class="learning-blurb">${escapeHtml(lesson.blurb)}</div>`,
            `<div class="learning-step-list">`,
            lesson.steps.map((step, index) => `
                <div class="learning-step${stepDone[index] ? " done" : ""}">
                    <div class="learning-step-copy">${escapeHtml(step)}</div>
                    <div class="learning-step-actions">
                        <button type="button" class="secondary" data-action="step" data-step-index="${index}" ${stepDone[index] ? "disabled" : ""}>${stepDone[index] ? "Done" : "Mark Done"}</button>
                    </div>
                </div>
            `).join(""),
            `</div>`,
            allStepsDone ? `<div class="learning-takeaway"><strong>Takeaway:</strong> ${escapeHtml(lesson.takeaway)}</div>` : "",
            `<div class="learning-current-actions">`,
            allStepsDone && !isLessonComplete(lesson.id) ? `<button type="button" data-action="complete">Complete Lesson</button>` : "",
            allStepsDone && isLessonComplete(lesson.id) ? `<button type="button" data-action="next">Next Lesson</button>` : "",
            `</div>`,
            `</div>`
        ].join("");
        if (returnButton) returnButton.classList.remove("hidden");
        state.els.exitButton?.classList.remove("hidden");
    }

    function renderCards() {
        if (!state.profile || !state.els.cards) return;
        state.els.cards.innerHTML = state.lessons.map((lesson) => {
            const complete = isLessonComplete(lesson.id);
            const active = state.profile.activeLessonId === lesson.id;
            return [
                `<div class="learning-card${complete ? " is-complete" : ""}">`,
                `<div class="learning-title">${escapeHtml(lesson.title)}</div>`,
                `<div class="learning-card-meta">${escapeHtml(lesson.goal)}</div>`,
                `<div class="learning-card-footer">`,
                `<span class="learning-card-status">${complete ? "Complete" : active ? "In progress" : "Ready"}</span>`,
                `<button type="button" class="secondary" data-action="start" data-lesson-id="${lesson.id}">${complete ? "Review" : active ? "Resume" : "Start"}</button>`,
                `</div>`,
                `</div>`
            ].join("");
        }).join("");
    }

    function renderNotebook() {
        if (!state.els.notebookCurrent || !state.els.notebookSave || !state.els.notebookList || !state.profile) return;
        const pinned = state.pinnedContext;
        const hasTexasCounty = !!(pinned && typeof pinned.texasCounty === "string" && pinned.texasCounty.trim());
        state.els.notebookCurrent.textContent = pinned ? pinned.placeLabel : "No pinned place yet.";
        state.els.notebookSave.disabled = !pinned;
        if (state.els.worksheetOpen) state.els.worksheetOpen.disabled = !state.profile?.notebookEntries?.length;
        if (state.els.notebookQuizStart) state.els.notebookQuizStart.disabled = !getQuizzableNotebookEntries().length;
        if (state.els.notebookCountyStatus) {
            const countyUnavailable = !!pinned && !hasTexasCounty && pinned.texasCountyContextSupported === false;
            state.els.notebookCountyStatus.hidden = !countyUnavailable;
            state.els.notebookCountyStatus.textContent = countyUnavailable
                ? "Texas county context is unavailable in this view. Use Texas as the container in Texas Map, Compare Maps, Satellite, or Topography 2D."
                : "";
        }
        if (!state.profile.notebookEntries.length) {
            state.els.notebookList.innerHTML = `<div class="notebook-empty">Save a pinned place to build your field notebook.</div>`;
            return;
        }
        state.els.notebookList.innerHTML = state.profile.notebookEntries.slice(0, 10).map(formatNotebookEntry).join("");
    }

    function render() {
        if (!state.profile) return;
        if (state.profileControls) state.profileControls.render();
        renderProgress();
        renderCurrentLesson();
        renderCards();
        renderNotebook();
        emitLessonChange();
    }

    function setActiveLesson(id) {
        if (!state.profile) return;
        state.profile.activeLessonId = getLessonById(id) ? id : null;
        writeStore();
        render();
    }

    function startLesson(id) {
        const lesson = getLessonById(id);
        if (!lesson) return;
        setActiveLesson(id);
        if (typeof state.onApplyPreset === "function") state.onApplyPreset(lesson);
    }

    function completeStep(stepIndex) {
        const lesson = getActiveLesson();
        if (!lesson || !Number.isInteger(stepIndex) || stepIndex < 0 || stepIndex >= lesson.steps.length) return;
        const stepDone = getStepState(lesson.id);
        stepDone[stepIndex] = true;
        state.profile.lessonStepProgress ||= Object.create(null);
        state.profile.lessonStepProgress[lesson.id] = stepDone;
        writeStore();
        render();
    }

    function completeLesson() {
        const lesson = getActiveLesson();
        if (!lesson) return;
        if (!state.profile.completedLessonIds.includes(lesson.id)) {
            state.profile.completedLessonIds.push(lesson.id);
        }
        writeStore();
        render();
    }

    function openNextLesson() {
        const current = getActiveLesson();
        if (!current) return;
        const index = state.lessons.findIndex((lesson) => lesson.id === current.id);
        const next = state.lessons[index + 1];
        if (next) startLesson(next.id);
        else setActiveLesson(null);
    }

    function saveNotebookEntry(entry) {
        if (!entry || !state.profile) return;
        state.profile.notebookEntries = [entry, ...state.profile.notebookEntries].slice(0, 10);
        if (state.els.notebookInput) state.els.notebookInput.value = "";
        writeStore();
        renderNotebook();
        notifyNotebookChange();
    }

    function restoreNotebookEntry(entryIndex) {
        if (!state.profile || !Number.isInteger(entryIndex) || entryIndex < 0) return;
        const entry = state.profile.notebookEntries[entryIndex];
        if (!entry) return;
        const lesson = getLessonById(entry.lessonId);
        state.profile.activeLessonId = lesson ? lesson.id : null;
        writeStore();
        render();
        if (typeof state.onRestoreNotebookEntry === "function") {
            state.onRestoreNotebookEntry({ ...entry }, lesson);
        }
    }

    function setPinnedContext(context) {
        state.pinnedContext = context || null;
        renderNotebook();
    }

    function setBestQuizStreak(value) {
        if (!state.profile || !Number.isFinite(value)) return;
        state.profile.bestQuizStreak = Math.max(state.profile.bestQuizStreak, value);
        writeStore();
        renderProgress();
    }

    function init(options) {
        state.lessons = Array.isArray(options.lessons) ? options.lessons.slice() : [];
        state.lessonById = new Map(state.lessons.map((lesson) => [lesson.id, lesson]));
        state.onApplyPreset = options.onApplyPreset || null;
        state.onRestoreNotebookEntry = options.onRestoreNotebookEntry || null;
        state.onLessonChange = options.onLessonChange || null;
        state.onLearnerChange = options.onLearnerChange || null;
        state.onNotebookChange = options.onNotebookChange || null;
        state.onStartNotebookQuiz = options.onStartNotebookQuiz || null;
        state.els = {
            progress: options.progressEl,
            current: options.currentEl,
            cards: options.cardsEl,
            returnButton: options.returnButtonEl,
            exitButton: options.exitButtonEl,
            profileSelect: options.profileSelectEl,
            profileCreateToggle: options.profileCreateToggleEl,
            profileRenameToggle: options.profileRenameToggleEl,
            profileDeleteToggle: options.profileDeleteToggleEl,
            profileForm: options.profileFormEl,
            profileFormLabel: options.profileFormLabelEl,
            profileName: options.profileNameEl,
            profileSubmit: options.profileSubmitEl,
            profileFormCancel: options.profileFormCancelEl,
            profileDeleteConfirm: options.profileDeleteConfirmEl,
            profileDeleteMessage: options.profileDeleteMessageEl,
            profileDeleteSubmit: options.profileDeleteSubmitEl,
            profileDeleteCancel: options.profileDeleteCancelEl,
            profileStatus: options.profileStatusEl,
            backupExport: options.backupExportEl,
            backupImport: options.backupImportEl,
            backupFile: options.backupFileEl,
            notebookCurrent: options.notebookCurrentEl,
            notebookCountyStatus: options.notebookCountyStatusEl,
            notebookInput: options.notebookInputEl,
            notebookSave: options.notebookSaveEl,
            notebookList: options.notebookListEl,
            notebookQuizStart: options.notebookQuizStartEl,
            worksheetOpen: options.worksheetOpenEl
        };
        if (!window.TexasLearningProfiles) throw new Error("TexasLearningProfiles must load before TexasLearningUI");
        if (!window.TexasLearningProfileUI) throw new Error("TexasLearningProfileUI must load before TexasLearningUI");
        const storageStatus=TexasLearningStorage.mount(options.storageStatusEl || null);
        try {
            let storage;
            try { storage=localStorage; }
            catch {
                storageStatus({kind:'unavailable',retry:null});
                throw new TexasLearningStorage.LoadError('Learner storage is unavailable.');
            }
            state.profileManager = window.TexasLearningProfiles.createManager(storage, {onStorageStatus:storageStatus});
        } catch (error) {
            if (!(error instanceof TexasLearningStorage.LoadError)) throw error;
            state.profileManager=null;state.profile=null;
            for (const el of Object.values(state.els)) {
                if (el instanceof HTMLButtonElement || el instanceof HTMLInputElement || el instanceof HTMLSelectElement) el.disabled=true;
            }
            return;
        }
        loadActiveProfile();
        state.profileControls = window.TexasLearningProfileUI.init({
            manager: state.profileManager,
            selectEl: state.els.profileSelect,
            createToggleEl: state.els.profileCreateToggle,
            renameToggleEl: state.els.profileRenameToggle,
            deleteToggleEl: state.els.profileDeleteToggle,
            formEl: state.els.profileForm,
            formLabelEl: state.els.profileFormLabel,
            nameEl: state.els.profileName,
            submitEl: state.els.profileSubmit,
            formCancelEl: state.els.profileFormCancel,
            deleteConfirmEl: state.els.profileDeleteConfirm,
            deleteMessageEl: state.els.profileDeleteMessage,
            deleteSubmitEl: state.els.profileDeleteSubmit,
            deleteCancelEl: state.els.profileDeleteCancel,
            statusEl: state.els.profileStatus,
            onBeforeChange: writeStore,
            onChange: finishProfileChange
        });
        if (window.TexasLearningBackupUI && options.backupExportEl && options.backupImportEl) {
            window.TexasLearningBackupUI.init({
                manager: state.profileManager,
                exportButton: options.backupExportEl,
                importButton: options.backupImportEl,
                fileInput: options.backupFileEl,
                preview: options.backupPreviewEl,
                previewText: options.backupPreviewTextEl,
                confirmButton: options.backupConfirmEl,
                cancelButton: options.backupCancelEl,
                status: options.backupStatusEl,
                onBeforeImport: writeStore,
                onAfterImport: () => {
                    state.profileControls.render();
                    finishProfileChange(true);
                }
            });
        }
        state.els.cards.addEventListener("click", (event) => {
            const button = event.target.closest("[data-action='start']");
            if (!button) return;
            startLesson(button.getAttribute("data-lesson-id"));
        });
        state.els.current.addEventListener("click", (event) => {
            const button = event.target.closest("button[data-action]");
            if (!button) return;
            const action = button.getAttribute("data-action");
            if (action === "step") completeStep(Number(button.getAttribute("data-step-index")));
            if (action === "complete") completeLesson();
            if (action === "next") openNextLesson();
        });
        state.els.returnButton.addEventListener("click", () => {
            const lesson = getActiveLesson();
            if (lesson) startLesson(lesson.id);
        });
        state.els.exitButton?.addEventListener("click", () => setActiveLesson(null));
        state.els.notebookSave.addEventListener("click", () => {
            if (!state.pinnedContext) return;
            saveNotebookEntry({
                ...state.pinnedContext,
                note: state.els.notebookInput.value.trim()
            });
        });
        state.els.notebookList.addEventListener("click", (event) => {
            const button = event.target.closest("[data-action='reopen-notebook']");
            if (!button) return;
            restoreNotebookEntry(Number(button.getAttribute("data-entry-index")));
        });
        if (state.els.notebookQuizStart) {
            state.els.notebookQuizStart.addEventListener("click", () => {
                const entries = getQuizzableNotebookEntries();
                if (!entries.length || typeof state.onStartNotebookQuiz !== "function") return;
                state.onStartNotebookQuiz(entries);
            });
        }
        render();
        notifyNotebookChange();
        notifyLearnerChange();
    }

    return {
        init,
        startLesson,
        setActiveLesson,
        completeStep,
        completeLesson,
        saveNotebookEntry,
        restoreNotebookEntry,
        setPinnedContext,
        setBestQuizStreak,
        getActiveLesson,
        getWorksheetSnapshot
    };
})();
