/* @vitest-environment jsdom */

import { describe, it, expect, beforeEach, vi } from "vitest";

function createMemoryStorage() {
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

function ensureLocalStorage() {
  const existing = globalThis.localStorage;
  if (
    existing &&
    typeof existing.getItem === "function" &&
    typeof existing.setItem === "function" &&
    typeof existing.clear === "function"
  ) {
    return existing;
  }

  const storage = createMemoryStorage();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: storage
  });
  return storage;
}

function buildDom() {
  document.body.innerHTML = `
    <select id="learner-profile-select"></select>
    <button id="learner-profile-create-toggle" type="button" aria-expanded="false">Add learner</button>
    <button id="learner-profile-rename-toggle" type="button" aria-expanded="false">Rename</button>
    <button id="learner-profile-delete-toggle" type="button" aria-expanded="false">Delete</button>
    <form id="learner-profile-form" hidden>
      <label id="learner-profile-form-label" for="learner-profile-name">Learner name</label>
      <input id="learner-profile-name" type="text" />
      <button id="learner-profile-submit" type="submit">Create</button>
      <button id="learner-profile-form-cancel" type="button">Cancel</button>
    </form>
    <div id="learner-profile-delete-confirm" hidden>
      <div id="learner-profile-delete-message"></div>
      <button id="learner-profile-delete-submit" type="button">Delete learner</button>
      <button id="learner-profile-delete-cancel" type="button">Cancel</button>
    </div>
    <div id="learner-profile-status"></div>
    <div id="learning-storage-status" hidden></div>
    <div id="learning-progress"></div>
    <div id="learning-current"></div>
    <div id="learning-cards"></div>
    <button id="learning-exit-btn" class="hidden">Leave lesson</button>
    <button id="learning-return-btn" class="hidden">Return</button>
    <div id="notebook-current"></div>
    <div id="notebook-county-status" role="status" hidden></div>
    <input id="notebook-note-input" type="text" />
    <button id="notebook-save-btn" type="button">Save</button>
    <div id="notebook-list"></div>
    <button id="notebook-quiz-start" type="button">Quiz Saved Pins</button>
    <button id="notebook-worksheet-open" type="button">Preview Worksheet</button>
  `;
}

const LESSONS = [
  {
    id: "distortion-basics",
    title: "Distortion Basics",
    goal: "Learn how the Texas map changes shape and scale.",
    blurb: "Start with compare mode.",
    preset: { containerName: "Texas", viewMode: "compare" },
    steps: ["Open the lesson", "Mark this step"],
    takeaway: "The same world can tell different stories.",
    completionMode: "manual"
  },
  {
    id: "projection-story",
    title: "Projection Story",
    goal: "Compare projection choices.",
    blurb: "Try another projection.",
    preset: { containerName: "Texas", viewMode: "compare" },
    steps: ["Switch projections"],
    takeaway: "Projection choice changes the map message.",
    completionMode: "manual"
  }
];

function getRefs() {
  return {
    profileSelectEl: document.getElementById("learner-profile-select"),
    profileCreateToggleEl: document.getElementById("learner-profile-create-toggle"),
    profileRenameToggleEl: document.getElementById("learner-profile-rename-toggle"),
    profileDeleteToggleEl: document.getElementById("learner-profile-delete-toggle"),
    profileFormEl: document.getElementById("learner-profile-form"),
    profileFormLabelEl: document.getElementById("learner-profile-form-label"),
    profileNameEl: document.getElementById("learner-profile-name"),
    profileSubmitEl: document.getElementById("learner-profile-submit"),
    profileFormCancelEl: document.getElementById("learner-profile-form-cancel"),
    profileDeleteConfirmEl: document.getElementById("learner-profile-delete-confirm"),
    profileDeleteMessageEl: document.getElementById("learner-profile-delete-message"),
    profileDeleteSubmitEl: document.getElementById("learner-profile-delete-submit"),
    profileDeleteCancelEl: document.getElementById("learner-profile-delete-cancel"),
    profileStatusEl: document.getElementById("learner-profile-status"),
    storageStatusEl: document.getElementById("learning-storage-status"),
    progressEl: document.getElementById("learning-progress"),
    currentEl: document.getElementById("learning-current"),
    cardsEl: document.getElementById("learning-cards"),
    returnButtonEl: document.getElementById("learning-return-btn"),
    exitButtonEl: document.getElementById("learning-exit-btn"),
    notebookCurrentEl: document.getElementById("notebook-current"),
    notebookCountyStatusEl: document.getElementById("notebook-county-status"),
    notebookInputEl: document.getElementById("notebook-note-input"),
    notebookSaveEl: document.getElementById("notebook-save-btn"),
    notebookListEl: document.getElementById("notebook-list"),
    notebookQuizStartEl: document.getElementById("notebook-quiz-start"),
    worksheetOpenEl: document.getElementById("notebook-worksheet-open")
  };
}

/** @type {any} */
let LearningUI;

beforeEach(async () => {
  vi.resetModules();
  delete window.TexasLearningProfiles;
  delete window.TexasLearningProfileUI;
  delete window.TexasLearningUI;
  ensureLocalStorage().clear();
  buildDom();
  await import("../../learning-storage.js");
  await import("../../learning-profiles.js");
  await import("../../learning-profile-ui.js");
  await import("../../place-labels.js");
  await import("../../learning-ui.js");
  LearningUI = window.TexasLearningUI;
});

describe("TexasLearningUI", () => {
  it("keeps a failed notebook save visibly pending and retries without adding a duplicate", () => {
    LearningUI.init({lessons: LESSONS, ...getRefs()});
    const before = localStorage.getItem("txproj.learning.v1");
    const actualWrite = localStorage.setItem.bind(localStorage);
    const write = vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("Full", "QuotaExceededError");
    });
    try {
      LearningUI.setPinnedContext({lat: 30, lon: -98, placeLabel: "Austin"});
      document.getElementById("notebook-note-input").value = "Keep my work";
      document.getElementById("notebook-save-btn").click();
      const banner = document.getElementById("learning-storage-status");
      expect(banner.hidden).toBe(false);
      expect(banner.textContent).toContain("Changes are not saved");
      expect(document.getElementById("notebook-list").textContent).toContain("Keep my work");
      expect(localStorage.getItem("txproj.learning.v1")).toBe(before);
      banner.querySelector("button").click();
      expect(banner.hidden).toBe(false);
      write.mockImplementation(actualWrite);
      banner.querySelector("button").click();
      expect(banner.hidden).toBe(true);
      const store = JSON.parse(localStorage.getItem("txproj.learning.v1"));
      expect(store.profiles.default.notebookEntries).toEqual([expect.objectContaining({note: "Keep my work"})]);
    } finally { write.mockRestore(); }
  });

  it("disables learner actions and preserves records when the store cannot be read", () => {
    LearningUI.init({lessons: LESSONS, ...getRefs()});
    const before = localStorage.getItem("txproj.learning.v1");
    buildDom();
    const read = vi.spyOn(localStorage, "getItem").mockImplementationOnce(() => {
      throw new DOMException("Denied", "SecurityError");
    });
    try {
      expect(() => LearningUI.init({lessons: LESSONS, ...getRefs()})).not.toThrow();
      expect(localStorage.getItem("txproj.learning.v1")).toBe(before);
      const banner = document.getElementById("learning-storage-status");
      expect(banner.hidden).toBe(false);
      expect(banner.textContent).toContain("Existing records have not been replaced");
      expect(banner.querySelector("button").disabled).toBe(false);
      expect(document.getElementById("notebook-save-btn").disabled).toBe(true);
      expect(document.getElementById("learner-profile-create-toggle").disabled).toBe(true);
    } finally { read.mockRestore(); }
  });

  it("starts and completes a lesson with persisted progress", () => {
    const onApplyPreset = vi.fn();

    expect(LearningUI.getActiveLesson()).toBe(null);
    expect(() => LearningUI.setPinnedContext({ placeLabel: "Before init" })).not.toThrow();

    LearningUI.init({
      lessons: LESSONS,
      ...getRefs(),
      onApplyPreset,
      onLessonChange: () => {}
    });

    expect(document.getElementById("learning-progress").textContent).toContain("0/2");

    document.querySelector("[data-action='start'][data-lesson-id='distortion-basics']").click();
    expect(onApplyPreset).toHaveBeenCalledWith(expect.objectContaining({ id: "distortion-basics" }));
    expect(document.getElementById("learning-return-btn").classList.contains("hidden")).toBe(false);

    const stepButtons = Array.from(document.querySelectorAll("#learning-current [data-action='step']"));
    expect(stepButtons).toHaveLength(2);
    stepButtons[0].click();
    document.querySelector("#learning-current [data-action='step']:not([disabled])").click();

    document.querySelector("#learning-current [data-action='complete']").click();

    const store = JSON.parse(localStorage.getItem("txproj.learning.v1"));
    expect(store.profiles.default.completedLessonIds).toEqual(["distortion-basics"]);
    expect(store.profiles.default.activeLessonId).toBe("distortion-basics");
    expect(document.getElementById("learning-progress").textContent).toContain("1/2");
    expect(document.getElementById("learning-current").textContent).toContain("Takeaway");
  });

  it("returns to the active preset without losing steps, and leaves only through the exit action", () => {
    const onApplyPreset=vi.fn();
    LearningUI.init({lessons:LESSONS,...getRefs(),onApplyPreset,onLessonChange:()=>{}});
    document.querySelector("[data-action='start'][data-lesson-id='distortion-basics']").click();
    document.querySelector("#learning-current [data-action='step']").click();
    const store=localStorage.getItem("txproj.learning.v1");
    document.getElementById("learning-return-btn").click();
    expect(onApplyPreset).toHaveBeenCalledTimes(2);
    expect(LearningUI.getActiveLesson().id).toBe("distortion-basics");
    expect(document.querySelectorAll("#learning-current [data-action='step'][disabled]")).toHaveLength(1);
    expect(localStorage.getItem("txproj.learning.v1")).toBe(store);
    expect(document.getElementById("learning-exit-btn").classList.contains("hidden")).toBe(false);
    document.getElementById("learning-exit-btn").click();
    expect(LearningUI.getActiveLesson()).toBeNull();
    expect(onApplyPreset).toHaveBeenCalledTimes(2);
    expect(document.getElementById("learning-return-btn").classList.contains("hidden")).toBe(true);
  });

  it("restores saved progress and notebook data, then saves a new notebook entry", () => {
    const onRestoreNotebookEntry = vi.fn();
    const onNotebookChange = vi.fn();
    const onStartNotebookQuiz = vi.fn();
    localStorage.setItem("txproj.learning.v1", JSON.stringify({
      activeProfileId: "default",
      profiles: {
        default: {
          completedLessonIds: ["distortion-basics"],
          activeLessonId: "projection-story",
          notebookEntries: [
            {
              timestamp: "2026-04-17T00:00:00.000Z",
              placeLabel: "Austin (ZIP 78701)",
              lat: 30.27,
              lon: -97.74,
              containerName: "Texas",
              texasCounty: "Travis",
              lessonId: "distortion-basics",
              note: "Capital city"
            }
          ],
          bestQuizStreak: 3,
          lastOpenedAt: "2026-04-16T23:00:00.000Z"
        }
      }
    }));

    LearningUI.init({
      lessons: LESSONS,
      ...getRefs(),
      onApplyPreset: () => {},
      onRestoreNotebookEntry,
      onNotebookChange,
      onStartNotebookQuiz,
      onLessonChange: () => {}
    });

    expect(document.getElementById("learning-progress").textContent).toContain("Best practice streak: 3");
    expect(document.getElementById("learning-current").textContent).toContain("Projection Story");
    expect(document.getElementById("notebook-list").textContent).toContain("Austin");
    expect(document.getElementById("notebook-quiz-start").disabled).toBe(false);
    expect(document.getElementById("notebook-worksheet-open").disabled).toBe(false);
    document.getElementById("notebook-quiz-start").click();
    expect(onStartNotebookQuiz).toHaveBeenCalledWith([
      expect.objectContaining({ placeLabel: "Austin (ZIP 78701)", lat: 30.27, lon: -97.74 })
    ]);
    const worksheetSnapshot = LearningUI.getWorksheetSnapshot();
    worksheetSnapshot.entries[0].placeLabel = "Changed outside state";
    expect(LearningUI.getWorksheetSnapshot().entries[0].placeLabel).toContain("Austin");
    document.querySelector("[data-action='reopen-notebook']").click();
    expect(onRestoreNotebookEntry).toHaveBeenCalledWith(
      expect.objectContaining({ placeLabel: "Austin (ZIP 78701)" }),
      expect.objectContaining({ id: "distortion-basics" })
    );
    expect(JSON.parse(localStorage.getItem("txproj.learning.v1")).profiles.default.activeLessonId)
      .toBe("distortion-basics");
    expect(document.getElementById("learning-current").textContent).toContain("Distortion Basics");

    LearningUI.setPinnedContext({
      timestamp: "2026-04-17T01:00:00.000Z",
      placeLabel: "Quito",
      lat: -0.18,
      lon: -78.47,
      containerName: "Texas",
      texasCounty: "El Paso",
      lessonId: "projection-story"
    });
    LearningUI.setBestQuizStreak(5);
    LearningUI.setBestQuizStreak(2);

    document.getElementById("notebook-note-input").value = "High elevation city";
    document.getElementById("notebook-save-btn").click();

    const store = JSON.parse(localStorage.getItem("txproj.learning.v1"));
    expect(store.profiles.default.bestQuizStreak).toBe(5);
    expect(store.profiles.default.notebookEntries[0]).toMatchObject({
      placeLabel: "Quito",
      texasCounty: "El Paso",
      note: "High elevation city"
    });
    expect(document.getElementById("notebook-note-input").value).toBe("");
    expect(document.getElementById("notebook-list").textContent).toContain("Quito");
    expect(onNotebookChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ placeLabel: "Quito" }),
      expect.objectContaining({ placeLabel: "Austin (ZIP 78701)" })
    ]);
  });

  it("explains missing county context without blocking notebook saves", () => {
    LearningUI.init({
      lessons: LESSONS,
      ...getRefs(),
      onApplyPreset: () => {},
      onLessonChange: () => {}
    });

    LearningUI.setPinnedContext({
      timestamp: "2026-04-17T02:00:00.000Z",
      placeLabel: "Quito",
      lat: -0.18,
      lon: -78.47,
      containerName: "Colorado",
      texasCounty: "",
      texasCountyContextSupported: false,
      lessonId: null
    });

    const countyStatus = document.getElementById("notebook-county-status");
    expect(countyStatus.hidden).toBe(false);
    expect(countyStatus.textContent).toContain("Texas county context is unavailable in this view");
    expect(document.getElementById("notebook-save-btn").disabled).toBe(false);

    document.getElementById("notebook-note-input").value = "County context intentionally unavailable";
    document.getElementById("notebook-save-btn").click();

    const store = JSON.parse(localStorage.getItem("txproj.learning.v1"));
    expect(store.profiles.default.notebookEntries[0]).toMatchObject({
      placeLabel: "Quito",
      texasCounty: "",
      note: "County context intentionally unavailable"
    });

    LearningUI.setPinnedContext({
      placeLabel: "Austin",
      lat: 30.27,
      lon: -97.74,
      containerName: "Texas",
      texasCounty: "Travis",
      lessonId: null
    });
    expect(countyStatus.hidden).toBe(true);
    expect(countyStatus.textContent).toBe("");
  });
});

it('keeps partial lesson steps with their learner across switches and reloads',()=>{
  LearningUI.init({lessons:LESSONS,...getRefs()});LearningUI.startLesson('distortion-basics');LearningUI.completeStep(1);
  expect(JSON.parse(localStorage.getItem('txproj.learning.v1')).profiles.default.lessonStepProgress['distortion-basics']).toEqual([false,true]);
  document.getElementById('learner-profile-create-toggle').click();document.getElementById('learner-profile-name').value='Other Learner';document.getElementById('learner-profile-submit').click();
  LearningUI.startLesson('distortion-basics');expect(document.querySelectorAll('[data-action=step][disabled]')).toHaveLength(0);LearningUI.completeStep(0);
  const select=document.getElementById('learner-profile-select');select.value='default';select.dispatchEvent(new Event('change'));
  expect(document.querySelector('[data-step-index="0"]').disabled).toBe(false);expect(document.querySelector('[data-step-index="1"]').disabled).toBe(true);
  buildDom();LearningUI.init({lessons:LESSONS,...getRefs()});
  expect(LearningUI.getActiveLesson().id).toBe('distortion-basics');expect(document.querySelector('[data-step-index="0"]').disabled).toBe(false);expect(document.querySelector('[data-step-index="1"]').disabled).toBe(true);
});

it('reports a failed step save and retries without replacing prior records',()=>{
  LearningUI.init({lessons:LESSONS,...getRefs()});LearningUI.startLesson('distortion-basics');const before=localStorage.getItem('txproj.learning.v1');
  const write=vi.spyOn(localStorage,'setItem').mockImplementationOnce(()=>{throw new DOMException('Full','QuotaExceededError');});
  try{
    LearningUI.completeStep(0);expect(localStorage.getItem('txproj.learning.v1')).toBe(before);
    const banner=document.getElementById('learning-storage-status');expect(banner.hidden).toBe(false);expect(banner.textContent).toContain('not saved');
    banner.querySelector('button').click();expect(banner.hidden).toBe(true);
    expect(JSON.parse(localStorage.getItem('txproj.learning.v1')).profiles.default.lessonStepProgress['distortion-basics']).toEqual([true,false]);
  }finally{write.mockRestore();}
});

it('shows all steps complete for a legacy completed lesson without adding step records',()=>{
  localStorage.setItem('txproj.learning.v1',JSON.stringify({activeLessonId:'distortion-basics',completedLessonIds:['distortion-basics']}));
  LearningUI.init({lessons:LESSONS,...getRefs()});
  expect(document.querySelectorAll('[data-action=step][disabled]')).toHaveLength(2);
  expect(JSON.parse(localStorage.getItem('txproj.learning.v1')).profiles.default.lessonStepProgress).toBeUndefined();
});
