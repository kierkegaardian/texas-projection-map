// @ts-check

var TexasLearningProfiles = (function() {
    const STORAGE_KEY = "txproj.learning.v1";
    const LEGACY_BACKUP_KEY = `${STORAGE_KEY}.pre-profiles`;
    const LEGACY_QUIZ_STREAK_KEY = "txproj.quiz.allTimeBestStreak.v1";
    const SCHEMA_VERSION = 2;
    const MAX_NAME_LENGTH = 40;

    /** @typedef {Record<string, unknown>} NotebookEntry */
    /**
     * @typedef {Object} LearningProfile
     * @property {string} name
     * @property {string} createdAt
     * @property {string[]} completedLessonIds
     * @property {string|null} activeLessonId
     * @property {NotebookEntry[]} notebookEntries
     * @property {number} bestQuizStreak
     * @property {Record<string,boolean[]>} [lessonStepProgress]
     * @property {string} lastOpenedAt
     */
    /**
     * @typedef {Object} LearningStore
     * @property {number} schemaVersion
     * @property {string} activeProfileId
     * @property {Record<string, LearningProfile>} profiles
     */

    /** @param {unknown} value @returns {value is Record<string,unknown>} */
    function isRecord(value) {
        return !!value && typeof value === "object" && !Array.isArray(value);
    }

    /** @param {unknown} value */
    function cleanName(value) {
        if (typeof value !== "string") return "";
        return value.trim().replace(/\s+/g, " ").slice(0, MAX_NAME_LENGTH);
    }

    /** @param {unknown} value */
    function cleanProfileId(value) {
        if (typeof value !== "string") return "";
        const id = value.trim();
        return /^[a-z0-9][a-z0-9_-]{0,79}$/i.test(id) ? id : "";
    }

    /** @param {unknown} value */
    function cleanStringList(value) {
        if (!Array.isArray(value)) return [];
        return Array.from(new Set(value.filter((item) => typeof item === "string")));
    }

    /** @param {unknown} value */
    function cleanNotebookEntries(value) {
        if (!Array.isArray(value)) return [];
        return value.filter(isRecord).slice(0, 10).map((entry) => ({ ...entry }));
    }

    /** @param {unknown} value @returns {Record<string,boolean[]>|undefined} */
    function cleanStepProgress(value) {
        if (!isRecord(value)) return undefined;
        /** @type {Record<string,boolean[]>} */
        const progress = Object.create(null);
        for (const [id, steps] of Object.entries(value)) {
            if (Array.isArray(steps)) progress[id] = Array.from(steps, step => step === true);
        }
        return Object.keys(progress).length ? progress : undefined;
    }

    /**
     * @param {unknown} value
     * @param {string} fallbackName
     * @param {string} now
     * @returns {LearningProfile}
     */
    function normalizeProfile(value, fallbackName, now) {
        const source = isRecord(value) ? value : {};
        const streak = Number(source.bestQuizStreak);
        const lessonStepProgress = cleanStepProgress(source.lessonStepProgress);
        return {
            ...(lessonStepProgress ? { lessonStepProgress } : {}),
            name: cleanName(source.name) || fallbackName,
            createdAt: typeof source.createdAt === "string" && source.createdAt ? source.createdAt : now,
            completedLessonIds: cleanStringList(source.completedLessonIds),
            activeLessonId: typeof source.activeLessonId === "string" ? source.activeLessonId : null,
            notebookEntries: cleanNotebookEntries(source.notebookEntries),
            bestQuizStreak: Number.isFinite(streak) ? Math.max(0, streak) : 0,
            lastOpenedAt: typeof source.lastOpenedAt === "string" ? source.lastOpenedAt : ""
        };
    }

    /** @param {unknown} value */
    function looksLikeLegacyProfile(value) {
        if (!isRecord(value)) return false;
        return ["completedLessonIds", "activeLessonId", "notebookEntries", "bestQuizStreak"]
            .some((key) => Object.prototype.hasOwnProperty.call(value, key));
    }

    /**
     * @param {unknown} value
     * @param {string} now
     * @returns {LearningStore}
     */
    function normalizeStore(value, now) {
        const source = isRecord(value) ? value : {};
        const rawProfiles = isRecord(source.profiles)
            ? Object.entries(source.profiles)
            : (looksLikeLegacyProfile(source) ? [["default", source]] : []);
        /** @type {Record<string, LearningProfile>} */
        const profiles = Object.create(null);
        for (const [rawId, rawProfile] of rawProfiles) {
            const id = cleanProfileId(rawId);
            if (!id) continue;
            profiles[id] = normalizeProfile(rawProfile, `Learner ${Object.keys(profiles).length + 1}`, now);
        }
        if (!Object.keys(profiles).length) {
            profiles.default = normalizeProfile({}, "Learner 1", now);
        }
        const requestedActiveId = cleanProfileId(source.activeProfileId);
        const activeProfileId = requestedActiveId && profiles[requestedActiveId]
            ? requestedActiveId
            : Object.keys(profiles)[0];
        return { schemaVersion: SCHEMA_VERSION, activeProfileId, profiles };
    }

    /** @param {LearningProfile} profile */
    function cloneProfile(profile) {
        return normalizeProfile(profile, profile.name, profile.createdAt);
    }

    /** @param {LearningStore} store */
    function cloneStore(store) {
        return normalizeStore(store, new Date().toISOString());
    }

    /**
     * @param {Storage} storage
     * @param {string} raw
     * @param {(message:string)=>never} failLoad
     */
    function preserveLegacyPayload(storage, raw, failLoad) {
        if (!raw) return;
        try {
            if (storage.getItem(LEGACY_BACKUP_KEY) === null) storage.setItem(LEGACY_BACKUP_KEY, raw);
        } catch {
            failLoad('The original learner records could not be backed up.');
        }
    }

    /**
     * @param {Storage} storage
     * @param {LearningStore} store
     * @param {(message:string)=>never} failLoad
     */
    function migrateLegacyQuizStreak(storage, store, failLoad) {
        try {
            const streak = Number(storage.getItem(LEGACY_QUIZ_STREAK_KEY));
            if (!Number.isFinite(streak) || streak <= 0 || !store.profiles.default) return;
            store.profiles.default.bestQuizStreak = Math.max(store.profiles.default.bestQuizStreak, streak);
        } catch {
            failLoad('The previous quiz record could not be read.');
        }
    }

    /**
     * @param {Storage} storage
     * @param {{ now?: () => string, onStorageStatus?: (status:LearningStorageStatus)=>void }} [options]
     */
    function createManager(storage, options = {}) {
        const now = options.now || (() => new Date().toISOString());
        const io=TexasLearningStorage.create(storage,options.onStorageStatus);
        const {raw,value:parsed}=io.read(STORAGE_KEY);
        if (raw!==null && (!isRecord(parsed) ||
            (!isRecord(parsed.profiles) && !looksLikeLegacyProfile(parsed)) ||
            Number(parsed.schemaVersion)>SCHEMA_VERSION)) {
            io.failLoad("Unsupported learner data format.");
        }
        let store = normalizeStore(parsed, now());
        if (!isRecord(parsed) || parsed.schemaVersion !== SCHEMA_VERSION) {
            migrateLegacyQuizStreak(storage, store, io.failLoad);
        }
        const serialized = JSON.stringify(store);
        if (raw && raw !== serialized) preserveLegacyPayload(storage, raw, io.failLoad);
        if (raw !== serialized) io.save(STORAGE_KEY, store);

        function listProfiles() {
            return Object.entries(store.profiles).map(([id, profile]) => ({ id, name: profile.name }));
        }

        function getActiveProfile() {
            return cloneProfile(store.profiles[store.activeProfileId]);
        }

        /** @param {LearningProfile} profile */
        function saveActiveProfile(profile) {
            const current = store.profiles[store.activeProfileId];
            store.profiles[store.activeProfileId] = normalizeProfile(profile, current.name, now());
            return io.save(STORAGE_KEY, store);
        }

        /** @param {string} profileId */
        function switchProfile(profileId) {
            if (!store.profiles[profileId]) throw new Error("That learner profile is unavailable.");
            store.activeProfileId = profileId;
            io.save(STORAGE_KEY, store);
            return getActiveProfile();
        }

        /** @param {string} name */
        function createProfile(name) {
            const displayName = cleanName(name);
            if (!displayName) throw new Error("Enter a learner name.");
            const duplicate = Object.values(store.profiles)
                .some((profile) => profile.name.toLocaleLowerCase() === displayName.toLocaleLowerCase());
            if (duplicate) throw new Error("A learner with that name already exists.");
            const createdAt = now();
            const slug = displayName.toLocaleLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "learner";
            const stamp = Math.max(0, Date.parse(createdAt) || 0).toString(36);
            let profileId = `learner-${slug}-${stamp}`;
            let suffix = 2;
            while (store.profiles[profileId]) profileId = `learner-${slug}-${stamp}-${suffix++}`;
            store.profiles[profileId] = normalizeProfile({ name: displayName, createdAt }, displayName, createdAt);
            store.activeProfileId = profileId;
            io.save(STORAGE_KEY, store);
            return { id: profileId, name: displayName };
        }

        /**
         * @param {string} profileId
         * @param {string} name
         */
        function renameProfile(profileId, name) {
            const profile = store.profiles[profileId];
            if (!profile) throw new Error("That learner profile is unavailable.");
            const displayName = cleanName(name);
            if (!displayName) throw new Error("Enter a learner name.");
            const duplicate = Object.entries(store.profiles).some(([id, candidate]) => (
                id !== profileId && candidate.name.toLocaleLowerCase() === displayName.toLocaleLowerCase()
            ));
            if (duplicate) throw new Error("A learner with that name already exists.");
            profile.name = displayName;
            io.save(STORAGE_KEY, store);
            return { id: profileId, name: displayName };
        }

        /** @param {string} profileId */
        function deleteProfile(profileId) {
            const profile = store.profiles[profileId];
            if (!profile) throw new Error("That learner profile is unavailable.");
            if (Object.keys(store.profiles).length === 1) throw new Error("Keep at least one learner profile.");
            const deletedName = profile.name;
            delete store.profiles[profileId];
            if (store.activeProfileId === profileId) {
                store.activeProfileId = Object.keys(store.profiles)[0];
            }
            io.save(STORAGE_KEY, store);
            return { id: profileId, name: deletedName, activeProfileId: store.activeProfileId };
        }

        /** @param {BackupStore} imported */
        function importBackup(imported) {
            const merged = TexasLearningBackup.merge(store, imported);
            store = merged.store;
            const saved = io.save(STORAGE_KEY, store);
            return { names: merged.names, saved };
        }

        return {
            retrySave: io.retry,
            getStorageStatus: io.getStatus,
            listProfiles,
            getActiveProfile,
            getActiveProfileId: () => store.activeProfileId,
            getStore: () => cloneStore(store),
            saveActiveProfile,
            switchProfile,
            createProfile,
            renameProfile,
            deleteProfile,
            importBackup
        };
    }

    return { STORAGE_KEY, LEGACY_BACKUP_KEY, LEGACY_QUIZ_STREAK_KEY, SCHEMA_VERSION, createManager, normalizeStore };
})();

globalThis.TexasLearningProfiles=TexasLearningProfiles;
