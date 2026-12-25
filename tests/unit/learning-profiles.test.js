/* @vitest-environment jsdom */

import { beforeEach, describe, expect, it, vi } from "vitest";

const NOW = "2026-07-15T01:00:00.000Z";

/** @returns {Storage} */
function createStorage() {
  const data = new Map();
  return {
    get length() {
      return data.size;
    },
    clear() {
      data.clear();
    },
    getItem(key) {
      const normalized = String(key);
      return data.has(normalized) ? data.get(normalized) : null;
    },
    key(index) {
      return Array.from(data.keys())[index] || null;
    },
    removeItem(key) {
      data.delete(String(key));
    },
    setItem(key, value) {
      data.set(String(key), String(value));
    }
  };
}

/** @type {any} */
let Profiles;

beforeEach(async () => {
  vi.resetModules();
  delete window.TexasLearningProfiles;
  await import("../../learning-storage.js");
  await import("../../learning-profiles.js");
  Profiles = window.TexasLearningProfiles;
});

describe("TexasLearningProfiles", () => {
  it("migrates the existing default profile without losing progress or notebook data", () => {
    const storage = createStorage();
    const legacy = JSON.stringify({
      activeProfileId: "default",
      profiles: {
        default: {
          completedLessonIds: ["distortion-basics"],
          activeLessonId: "projection-story",
          notebookEntries: [{ placeLabel: "Austin", note: "Capital" }],
          bestQuizStreak: 4,
          lastOpenedAt: "2026-07-14T23:00:00.000Z"
        }
      }
    });
    storage.setItem(Profiles.STORAGE_KEY, legacy);
    storage.setItem(Profiles.LEGACY_QUIZ_STREAK_KEY, "6");

    const manager = Profiles.createManager(storage, { now: () => NOW });
    const migrated = JSON.parse(storage.getItem(Profiles.STORAGE_KEY));

    expect(storage.getItem(Profiles.LEGACY_BACKUP_KEY)).toBe(legacy);
    expect(migrated).toMatchObject({ schemaVersion: 2, activeProfileId: "default" });
    expect(manager.listProfiles()).toEqual([{ id: "default", name: "Learner 1" }]);
    expect(manager.getActiveProfile()).toMatchObject({
      name: "Learner 1",
      completedLessonIds: ["distortion-basics"],
      activeLessonId: "projection-story",
      notebookEntries: [{ placeLabel: "Austin", note: "Capital" }],
      bestQuizStreak: 6,
      lastOpenedAt: "2026-07-14T23:00:00.000Z"
    });

    storage.setItem(Profiles.LEGACY_QUIZ_STREAK_KEY, "9");
    const reloaded = Profiles.createManager(storage, { now: () => NOW });
    expect(reloaded.getActiveProfile().bestQuizStreak).toBe(6);
  });

  it("keeps each created learner's notebook and progress separate across switches and reloads", () => {
    const storage = createStorage();
    const manager = Profiles.createManager(storage, { now: () => NOW });
    const first = manager.getActiveProfile();
    first.completedLessonIds = ["distortion-basics"];
    first.notebookEntries = [{ placeLabel: "Austin", note: "First learner" }];
    first.bestQuizStreak = 5;
    manager.saveActiveProfile(first);

    const created = manager.createProfile("Avery");
    const second = manager.getActiveProfile();
    expect(second.completedLessonIds).toEqual([]);
    expect(second.notebookEntries).toEqual([]);
    second.completedLessonIds = ["projection-story"];
    second.notebookEntries = [{ placeLabel: "Quito", note: "Avery's note" }];
    second.bestQuizStreak = 2;
    manager.saveActiveProfile(second);

    manager.switchProfile("default");
    expect(manager.getActiveProfile()).toMatchObject({
      completedLessonIds: ["distortion-basics"],
      notebookEntries: [{ placeLabel: "Austin", note: "First learner" }],
      bestQuizStreak: 5
    });

    manager.switchProfile(created.id);
    const reloaded = Profiles.createManager(storage, { now: () => NOW });
    expect(reloaded.getActiveProfileId()).toBe(created.id);
    expect(reloaded.getActiveProfile()).toMatchObject({
      name: "Avery",
      completedLessonIds: ["projection-story"],
      notebookEntries: [{ placeLabel: "Quito", note: "Avery's note" }],
      bestQuizStreak: 2
    });
  });

  it("renames without losing records and safely deletes only when another learner remains", () => {
    const storage = createStorage();
    const manager = Profiles.createManager(storage, { now: () => NOW });
    expect(() => manager.deleteProfile("default")).toThrow("Keep at least one learner profile.");
    expect(() => manager.createProfile("   ")).toThrow("Enter a learner name.");

    const created = manager.createProfile("Avery");
    const active = manager.getActiveProfile();
    active.completedLessonIds = ["projection-story"];
    active.notebookEntries = [{ placeLabel: "Quito", note: "Keep this" }];
    active.bestQuizStreak = 3;
    manager.saveActiveProfile(active);

    expect(manager.renameProfile(created.id, "Avery T.")).toEqual({ id: created.id, name: "Avery T." });
    expect(manager.getActiveProfile()).toMatchObject({
      name: "Avery T.",
      completedLessonIds: ["projection-story"],
      notebookEntries: [{ placeLabel: "Quito", note: "Keep this" }],
      bestQuizStreak: 3
    });
    expect(() => manager.renameProfile(created.id, "learner 1")).toThrow("already exists");

    expect(manager.deleteProfile(created.id)).toMatchObject({ name: "Avery T.", activeProfileId: "default" });
    expect(manager.listProfiles()).toEqual([{ id: "default", name: "Learner 1" }]);
    expect(manager.getActiveProfileId()).toBe("default");
  });
});

it('clones and preserves optional per-lesson steps without changing legacy profiles',()=>{
  const storage=createStorage(),manager=Profiles.createManager(storage,{now:()=>NOW});
  expect(manager.getActiveProfile().lessonStepProgress).toBeUndefined();
  const profile=manager.getActiveProfile();profile.notebookEntries=[{note:'Keep notebook'}];
  profile.lessonStepProgress=JSON.parse('{"distortion-basics":[true,1,null],"__proto__":[true],"invalid":"value"}');
  manager.saveActiveProfile(profile);
  const copy=manager.getActiveProfile();expect(copy.lessonStepProgress['distortion-basics']).toEqual([true,false,false]);
  expect(copy.lessonStepProgress.invalid).toBeUndefined();expect(Object.getPrototypeOf(copy.lessonStepProgress)).toBeNull();
  copy.lessonStepProgress['distortion-basics'][0]=false;
  expect(manager.getActiveProfile().lessonStepProgress['distortion-basics'][0]).toBe(true);
  const reloaded=Profiles.createManager(storage,{now:()=>NOW}).getActiveProfile();
  expect(reloaded.notebookEntries).toEqual([{note:'Keep notebook'}]);expect(reloaded.lessonStepProgress['distortion-basics']).toEqual([true,false,false]);
});
