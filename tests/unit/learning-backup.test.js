/* @vitest-environment jsdom */
import {beforeEach,describe,expect,it,vi} from 'vitest';

const NOW = '2026-09-24T12:00:00.000Z';
/** @type {any} */ let Backup;
/** @type {any} */ let Profiles;

function storage() {
    const data = new Map();
    return {
        getItem: key => data.get(key) ?? null,
        setItem: (key,value) => data.set(key,String(value)),
        removeItem: key => data.delete(key)
    };
}

beforeEach(async () => {
    vi.resetModules();
    await import('../../learning-storage.js');
    await import('../../learning-backup.js');
    await import('../../learning-profiles.js');
    Backup = globalThis.TexasLearningBackup;
    Profiles = globalThis.TexasLearningProfiles;
});

describe('learner backup', () => {
    it('round trips all learner records and adds colliding profiles without replacing local records', () => {
        const source = Profiles.createManager(storage(),{now:()=>NOW});
        const first = source.getActiveProfile();
        first.notebookEntries = [{placeLabel:'Austin',note:'Source note'}];
        first.lessonStepProgress = {'distortion-basics':[true,false]};
        first.bestQuizStreak = 8;
        source.saveActiveProfile(first);
        source.createProfile('Avery');
        const backup = Backup.parse(Backup.serialize(source.getStore(),NOW));

        const targetStorage = storage();
        const target = Profiles.createManager(targetStorage,{now:()=>NOW});
        const local = target.getActiveProfile();
        local.notebookEntries = [{placeLabel:'Quito',note:'Keep local note'}];
        target.saveActiveProfile(local);

        const result = target.importBackup(backup);
        expect(result).toEqual({names:['Learner 1 (import 2)','Avery'],saved:true});
        expect(target.listProfiles()).toHaveLength(3);
        expect(target.getStore().profiles.default.notebookEntries[0].note).toBe('Keep local note');
        expect(target.getActiveProfile().name).toBe('Avery');
        const imported = Object.values(target.getStore().profiles).find(profile => profile.name === 'Learner 1 (import 2)');
        expect(imported).toMatchObject({notebookEntries:[{note:'Source note'}],bestQuizStreak:8,lessonStepProgress:{'distortion-basics':[true,false]}});
        expect(Profiles.createManager(targetStorage,{now:()=>NOW}).listProfiles()).toHaveLength(3);
    });

    it('rejects malformed, future and oversized files before any import', () => {
        const manager = Profiles.createManager(storage(),{now:()=>NOW});
        const valid = JSON.parse(Backup.serialize(manager.getStore(),NOW));
        expect(() => Backup.parse('{')).toThrow('readable JSON');
        expect(() => Backup.parse(JSON.stringify({...valid,version:2}))).toThrow('not a supported');
        expect(() => Backup.parse(JSON.stringify({...valid,store:{...valid.store,activeProfileId:'missing'}}))).toThrow('not a supported');
        const tooMany = structuredClone(valid);
        tooMany.store.profiles.default.notebookEntries = Array.from({length:11},()=>({note:'x'}));
        expect(() => Backup.parse(JSON.stringify(tooMany))).toThrow('not a supported');
        const unsafe = structuredClone(valid);
        unsafe.store.profiles.default.notebookEntries = [{note:{toString:null}}];
        expect(() => Backup.parse(JSON.stringify(unsafe))).toThrow('not a supported');
        expect(() => Backup.parse(' '.repeat(Backup.MAX_BYTES + 1))).toThrow('too large');
        expect(manager.listProfiles()).toHaveLength(1);
    });

    it('reports an unsaved import for storage failure and retains the retry', () => {
        const destination = storage();
        const manager = Profiles.createManager(destination,{now:()=>NOW});
        const source = Profiles.createManager(storage(),{now:()=>NOW});
        source.createProfile('Avery');
        const imported = Backup.parse(Backup.serialize(source.getStore(),NOW));
        const previous = destination.setItem;
        destination.setItem = () => {throw new Error('storage full');};
        expect(manager.importBackup(imported).saved).toBe(false);
        expect(manager.getStorageStatus().kind).toBe('unsaved');
        expect(manager.listProfiles()).toHaveLength(3);
        destination.setItem = previous;
        expect(manager.retrySave()).toBe(true);
        expect(Profiles.createManager(destination,{now:()=>NOW}).listProfiles()).toHaveLength(3);
    });

    it('keeps imported reserved profile IDs as records without changing the store prototype', () => {
        const manager = Profiles.createManager(storage(),{now:()=>NOW});
        const file = JSON.parse(Backup.serialize(manager.getStore(),NOW));
        file.store.profiles = JSON.parse(JSON.stringify({default:file.store.profiles.default})
            .replace('"default":','"constructor":'));
        file.store.activeProfileId = 'constructor';
        const imported = Backup.parse(JSON.stringify(file));
        const merged = Backup.merge(manager.getStore(),imported).store;
        expect(Object.getPrototypeOf(merged.profiles)).toBeNull();
        expect(Object.hasOwn(merged.profiles,'constructor')).toBe(true);
        expect(merged.activeProfileId).toBe('constructor');
    });
});
