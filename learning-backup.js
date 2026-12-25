// @ts-check

/** @typedef {{name:string,createdAt:string,completedLessonIds:string[],activeLessonId:string|null,notebookEntries:Record<string,unknown>[],bestQuizStreak:number,lastOpenedAt:string,lessonStepProgress?:Record<string,boolean[]>}} BackupProfile */
/** @typedef {{schemaVersion:number,activeProfileId:string,profiles:Record<string,BackupProfile>}} BackupStore */

var TexasLearningBackup = (() => {
    const FORMAT = 'texas-projection-learners';
    const VERSION = 1;
    const MAX_BYTES = 2 * 1024 * 1024;
    const MAX_PROFILES = 100;
    /** @param {unknown} value @returns {value is Record<string,unknown>} */
    const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
    /** @param {unknown} value @returns {value is string[]} */
    const strings = value => Array.isArray(value) && value.every(item => typeof item === 'string');
    /** @param {Record<string,unknown>} entry */
    function validEntry(entry) {
        const textFields = ['timestamp','placeLabel','note','containerName','texasCounty'];
        if (textFields.some(key => entry[key] !== undefined && typeof entry[key] !== 'string')) return false;
        if (entry.lessonId !== undefined && entry.lessonId !== null && typeof entry.lessonId !== 'string') return false;
        if (entry.texasCountyContextSupported !== undefined && typeof entry.texasCountyContextSupported !== 'boolean') return false;
        return (entry.lat === undefined || numberIn(entry.lat,-90,90)) &&
            (entry.lon === undefined || numberIn(entry.lon,-180,180));
    }
    /** @param {unknown} value @param {number} min @param {number} max */
    const numberIn = (value,min,max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

    /** @param {unknown} value @returns {value is BackupProfile} */
    function validProfile(value) {
        if (!record(value)) return false;
        const steps = value.lessonStepProgress;
        return typeof value.name === 'string' && !!value.name.trim() && value.name.length <= 40 &&
            typeof value.createdAt === 'string' && strings(value.completedLessonIds) &&
            (value.activeLessonId === null || typeof value.activeLessonId === 'string') &&
            Array.isArray(value.notebookEntries) && value.notebookEntries.length <= 10 &&
            value.notebookEntries.every(entry => record(entry) && validEntry(entry)) &&
            typeof value.bestQuizStreak === 'number' && Number.isFinite(value.bestQuizStreak) && value.bestQuizStreak >= 0 &&
            typeof value.lastOpenedAt === 'string' &&
            (steps === undefined || (record(steps) && Object.values(steps).every(
                progress => Array.isArray(progress) && progress.every(done => typeof done === 'boolean')
            )));
    }

    /** @param {unknown} value @returns {value is BackupStore} */
    function validStore(value) {
        if (!record(value) || value.schemaVersion !== 2 || !record(value.profiles)) return false;
        const entries = Object.entries(value.profiles);
        return entries.length > 0 && entries.length <= MAX_PROFILES &&
            typeof value.activeProfileId === 'string' &&
            Object.prototype.hasOwnProperty.call(value.profiles, value.activeProfileId) &&
            entries.every(([id, profile]) => /^[a-z0-9][a-z0-9_-]{0,79}$/i.test(id) && validProfile(profile));
    }

    /** @param {BackupStore} store @param {string} exportedAt */
    function serialize(store, exportedAt) {
        if (!validStore(store)) throw new Error('Learner records are not ready to back up.');
        const text = JSON.stringify({format:FORMAT,version:VERSION,exportedAt,store}, null, 2);
        if (new Blob([text]).size > MAX_BYTES) throw new Error('Learner records exceed the backup size limit.');
        return text;
    }

    /** @param {string} text @returns {BackupStore} */
    function parse(text) {
        if (typeof text !== 'string' || new Blob([text]).size > MAX_BYTES) throw new Error('Backup file is too large.');
        /** @type {unknown} */ let decoded;
        try { decoded = JSON.parse(text); }
        catch { throw new Error('This is not a readable JSON backup.'); }
        if (!record(decoded) || decoded.format !== FORMAT || decoded.version !== VERSION || !validStore(decoded.store)) {
            throw new Error('This is not a supported Texas Projection learner backup.');
        }
        return decoded.store;
    }

    /** @param {BackupStore} existing @param {BackupStore} imported @returns {{store:BackupStore,names:string[]}} */
    function merge(existing, imported) {
        if (!validStore(existing) || !validStore(imported)) throw new Error('Learner records cannot be merged.');
        if (Object.keys(existing.profiles).length + Object.keys(imported.profiles).length > MAX_PROFILES) {
            throw new Error('This device cannot hold that many learner profiles.');
        }
        /** @type {BackupStore} */
        const next = JSON.parse(JSON.stringify(existing));
        next.profiles = Object.assign(Object.create(null), next.profiles);
        const usedNames = new Set(Object.values(next.profiles).map(profile => profile.name.toLocaleLowerCase()));
        /** @type {string[]} */ const names = [];
        /** @type {Record<string,string>} */ const idMap = Object.create(null);
        for (const [originalId, profile] of Object.entries(imported.profiles)) {
            let id = originalId;
            let suffix = 2;
            while (Object.prototype.hasOwnProperty.call(next.profiles, id)) {
                id = `${originalId.slice(0, 68)}-import-${suffix++}`;
            }
            let name = profile.name;
            suffix = 2;
            while (usedNames.has(name.toLocaleLowerCase())) {
                const tail = ` (import ${suffix++})`;
                name = `${profile.name.slice(0, 40 - tail.length)}${tail}`;
            }
            const copy = JSON.parse(JSON.stringify(profile));
            copy.name = name;
            next.profiles[id] = copy;
            usedNames.add(name.toLocaleLowerCase());
            names.push(name);
            idMap[originalId] = id;
        }
        next.activeProfileId = idMap[imported.activeProfileId];
        return {store:next,names};
    }

    return {FORMAT,VERSION,MAX_BYTES,serialize,parse,merge};
})();
globalThis.TexasLearningBackup = TexasLearningBackup;
