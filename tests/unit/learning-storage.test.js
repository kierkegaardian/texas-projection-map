/* @vitest-environment jsdom */
import {beforeEach,describe,expect,it,vi} from 'vitest';

const key='txproj.learning.v1';
let Profiles;
beforeEach(async()=>{
    vi.resetModules();
    await import('../../learning-storage.js');
    await import('../../learning-profiles.js');
    Profiles=globalThis.TexasLearningProfiles;
});

function fixture() {
    const values=new Map();
    const storage={
        getItem:vi.fn(key=>values.get(key)??null),
        setItem:vi.fn((key,value)=>values.set(key,String(value)))
    };
    const manager=Profiles.createManager(storage);
    const first=manager.getActiveProfile();
    first.notebookEntries=[{lat:30,lon:-98,note:'First private note'}];
    first.completedLessonIds=['distortion-basics'];
    manager.saveActiveProfile(first);
    const second=manager.createProfile('Second');
    const profile=manager.getActiveProfile();
    profile.notebookEntries=[{lat:0,lon:-78,note:'Second private note'}];
    profile.bestQuizStreak=7;
    manager.saveActiveProfile(profile);
    storage.setItem.mockClear();
    return {storage,values,manager,second};
}

describe('learner storage failures',()=>{
    it('does not initialize or overwrite populated storage after a read error',()=>{
        const {storage,values}=fixture(),before=values.get(key),status=vi.fn();
        storage.getItem.mockImplementationOnce(()=>{throw new DOMException('Denied','SecurityError');});
        expect(()=>Profiles.createManager(storage,{onStorageStatus:status})).toThrow(globalThis.TexasLearningStorage.LoadError);
        expect(status).toHaveBeenLastCalledWith({kind:'unavailable',retry:null});
        expect(storage.setItem).not.toHaveBeenCalled();
        expect(values.get(key)).toBe(before);
        expect(Profiles.createManager(storage).listProfiles()).toHaveLength(2);
        expect(values.get(key)).toBe(before);
    });

    it.each(['{broken','null','[]','{}','{"schemaVersion":3,"profiles":{"default":{"notebookEntries":[{"note":"Future"}]}}}'])
    ('leaves unreadable or unsupported stored bytes untouched: %s',raw=>{
        const {storage,values}=fixture();values.set(key,raw);
        expect(()=>Profiles.createManager(storage)).toThrow(globalThis.TexasLearningStorage.LoadError);
        expect(storage.setItem).not.toHaveBeenCalled();
        expect(values.get(key)).toBe(raw);
    });

    it('retries the latest whole store after failed saves and learner switches',()=>{
        const {storage,values,second}=fixture(),before=values.get(key),status=vi.fn();
        const manager=Profiles.createManager(storage,{onStorageStatus:status});
        const actualWrite=storage.setItem.getMockImplementation();
        storage.setItem.mockImplementation(()=>{throw new DOMException('Full','QuotaExceededError');});
        const profile=manager.getActiveProfile();
        profile.notebookEntries.push({lat:1,lon:2,note:'Pending second note'});
        expect(manager.saveActiveProfile(profile)).toBe(false);
        manager.switchProfile('default');
        const first=manager.getActiveProfile();first.bestQuizStreak=9;manager.saveActiveProfile(first);
        manager.renameProfile(second.id,'Renamed second');
        expect(values.get(key)).toBe(before);
        expect(manager.getStorageStatus().kind).toBe('unsaved');
        expect(manager.retrySave()).toBe(false);
        storage.setItem.mockImplementation(actualWrite);
        expect(manager.retrySave()).toBe(true);
        expect(status).toHaveBeenLastCalledWith({kind:'saved',retry:null});
        const reloaded=Profiles.createManager(storage);
        expect(reloaded.getActiveProfileId()).toBe('default');
        expect(reloaded.getActiveProfile()).toMatchObject({bestQuizStreak:9,notebookEntries:[{note:'First private note'}]});
        reloaded.switchProfile(second.id);
        expect(reloaded.getActiveProfile()).toMatchObject({name:'Renamed second',bestQuizStreak:7,notebookEntries:[{note:'Second private note'},{note:'Pending second note'}]});
        const count=storage.setItem.mock.calls.length;
        expect(manager.retrySave()).toBe(true);
        expect(storage.setItem).toHaveBeenCalledTimes(count);
    });

    it.each(['streak-read','backup-read','backup-write'])('keeps the legacy payload intact until migration can complete: %s',fault=>{
        const {storage,values}=fixture();
        const raw=JSON.stringify({notebookEntries:[{note:'Old note'}],bestQuizStreak:4});
        values.set(key,raw);values.set(Profiles.LEGACY_QUIZ_STREAK_KEY,'9');
        const get=storage.getItem.getMockImplementation(),set=storage.setItem.getMockImplementation();
        storage.getItem.mockImplementation(k=>{
            if(k===(fault==='streak-read'?Profiles.LEGACY_QUIZ_STREAK_KEY:Profiles.LEGACY_BACKUP_KEY)&&fault!=='backup-write')throw new Error('QA read fault');
            return get(k);
        });
        if(fault==='backup-write')storage.setItem.mockImplementation((k,v)=>{
            if(k===Profiles.LEGACY_BACKUP_KEY)throw new Error('QA write fault');
            return set(k,v);
        });
        expect(()=>Profiles.createManager(storage)).toThrow(globalThis.TexasLearningStorage.LoadError);
        expect(values.get(key)).toBe(raw);
        expect(storage.setItem.mock.calls.some(([k])=>k===key)).toBe(false);
        storage.getItem.mockImplementation(get);storage.setItem.mockImplementation(set);
        const recovered=Profiles.createManager(storage);
        expect(recovered.getActiveProfile()).toMatchObject({bestQuizStreak:9,notebookEntries:[{note:'Old note'}]});
        expect(values.get(Profiles.LEGACY_BACKUP_KEY)).toBe(raw);
    });
});
