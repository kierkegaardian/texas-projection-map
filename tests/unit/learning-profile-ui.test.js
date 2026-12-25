/* @vitest-environment jsdom */

import { beforeEach, describe, expect, it, vi } from "vitest";

function createStorage() {
  const data = new Map();
  return {
    get length() { return data.size; },
    clear() { data.clear(); },
    getItem(key) { return data.has(String(key)) ? data.get(String(key)) : null; },
    key(index) { return Array.from(data.keys())[index] || null; },
    removeItem(key) { data.delete(String(key)); },
    setItem(key, value) { data.set(String(key), String(value)); }
  };
}

function buildDom() {
  document.body.innerHTML = `
    <select id="profile-select"></select>
    <button id="profile-create" aria-expanded="false">Add</button>
    <button id="profile-rename" aria-expanded="false">Rename</button>
    <button id="profile-delete" aria-expanded="false">Delete</button>
    <form id="profile-form" hidden>
      <label id="profile-label" for="profile-name"></label>
      <input id="profile-name">
      <button id="profile-submit" type="submit"></button>
      <button id="profile-form-cancel" type="button">Cancel</button>
    </form>
    <div id="profile-delete-confirm" hidden>
      <div id="profile-delete-message"></div>
      <button id="profile-delete-submit" type="button">Delete learner</button>
      <button id="profile-delete-cancel" type="button">Cancel</button>
    </div>
    <div id="profile-status"></div>
  `;
}

function getElements() {
  return {
    selectEl: document.getElementById("profile-select"),
    createToggleEl: document.getElementById("profile-create"),
    renameToggleEl: document.getElementById("profile-rename"),
    deleteToggleEl: document.getElementById("profile-delete"),
    formEl: document.getElementById("profile-form"),
    formLabelEl: document.getElementById("profile-label"),
    nameEl: document.getElementById("profile-name"),
    submitEl: document.getElementById("profile-submit"),
    formCancelEl: document.getElementById("profile-form-cancel"),
    deleteConfirmEl: document.getElementById("profile-delete-confirm"),
    deleteMessageEl: document.getElementById("profile-delete-message"),
    deleteSubmitEl: document.getElementById("profile-delete-submit"),
    deleteCancelEl: document.getElementById("profile-delete-cancel"),
    statusEl: document.getElementById("profile-status")
  };
}

/** @type {any} */
let Profiles;
/** @type {any} */
let ProfileUI;

beforeEach(async () => {
  vi.resetModules();
  delete window.TexasLearningProfiles;
  delete window.TexasLearningProfileUI;
  buildDom();
  await import("../../learning-storage.js");
  await import("../../learning-profiles.js");
  await import("../../learning-profile-ui.js");
  Profiles = window.TexasLearningProfiles;
  ProfileUI = window.TexasLearningProfileUI;
});

describe("TexasLearningProfileUI", () => {
  it("fails clearly when required profile controls are missing", () => {
    const manager = Profiles.createManager(createStorage());
    expect(() => ProfileUI.init({
      manager,
      ...getElements(),
      deleteMessageEl: null
    })).toThrow("Missing learner profile controls: deleteMessageEl");
  });

  it("creates, renames, cancels deletion, and safely deletes the active learner", () => {
    const manager = Profiles.createManager(createStorage(), { now: () => "2026-07-15T00:00:00.000Z" });
    const elements = getElements();
    const onBeforeChange = vi.fn();
    const onChange = vi.fn();
    ProfileUI.init({ manager, ...elements, onBeforeChange, onChange });

    expect(elements.deleteToggleEl.disabled).toBe(true);
    elements.createToggleEl.click();
    expect(elements.formEl.hidden).toBe(false);
    elements.createToggleEl.click();
    expect(elements.formEl.hidden).toBe(true);
    expect(document.activeElement).toBe(elements.createToggleEl);
    elements.createToggleEl.click();
    elements.nameEl.value = "Avery";
    elements.formEl.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    expect(manager.getActiveProfile().name).toBe("Avery");
    expect(elements.deleteToggleEl.disabled).toBe(false);
    expect(document.activeElement).toBe(elements.createToggleEl);

    elements.renameToggleEl.click();
    expect(elements.nameEl.value).toBe("Avery");
    elements.nameEl.value = "Avery T.";
    elements.formEl.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    expect(manager.getActiveProfile().name).toBe("Avery T.");
    expect(document.activeElement).toBe(elements.renameToggleEl);

    elements.deleteToggleEl.click();
    expect(elements.deleteMessageEl.textContent).toContain("Delete Avery T.");
    elements.deleteCancelEl.click();
    expect(elements.deleteConfirmEl.hidden).toBe(true);
    expect(document.activeElement).toBe(elements.deleteToggleEl);
    elements.deleteToggleEl.click();
    elements.deleteSubmitEl.click();
    expect(manager.getActiveProfileId()).toBe("default");
    expect(elements.deleteToggleEl.disabled).toBe(true);
    expect(document.activeElement).toBe(elements.selectEl);
    expect(onBeforeChange).toHaveBeenCalledTimes(3);
    expect(onChange.mock.calls).toEqual([[true], [false], [true]]);
  });
});
