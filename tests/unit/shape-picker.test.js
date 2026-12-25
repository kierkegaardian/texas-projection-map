/* @vitest-environment jsdom */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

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
      const k = String(key);
      return data.has(k) ? data.get(k) : null;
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

/** @type {any} */
let SP;

/** Build minimal DOM elements that TexasShapePicker.init expects. */
function buildPickerDom() {
  const modal = document.createElement("div");
  modal.id = "shape-picker-modal";

  const backdrop = document.createElement("div");
  backdrop.id = "shape-picker-backdrop";

  const openButton = document.createElement("button");
  openButton.id = "container-picker-btn";

  const closeButton = document.createElement("button");
  closeButton.id = "shape-picker-close";

  const searchInput = document.createElement("input");
  searchInput.id = "shape-picker-search";

  const results = document.createElement("div");
  results.id = "shape-picker-results";

  const currentLabel = document.createElement("span");
  currentLabel.id = "container-current";

  document.body.appendChild(modal);
  document.body.appendChild(backdrop);
  document.body.appendChild(openButton);
  document.body.appendChild(closeButton);
  document.body.appendChild(searchInput);
  document.body.appendChild(results);
  document.body.appendChild(currentLabel);

  return { modal, backdrop, openButton, closeButton, searchInput, results, currentLabel };
}

const SAMPLE_ITEMS = [
  { name: "Texas", group: "state" },
  { name: "France", group: "country" },
  { name: "Brazil", group: "country" },
  { name: "California", group: "state" },
  { name: "Circle", group: "custom" }
];

beforeEach(async () => {
  vi.resetModules();
  delete window.TexasShapePicker;
  ensureLocalStorage().clear();
  document.body.innerHTML = "";

  await import("../../shape-picker.js");
  SP = window.TexasShapePicker;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("TexasShapePicker", () => {
  describe("recents storage", () => {
    it("selecting an item writes to localStorage", () => {
      const dom = buildPickerDom();
      const selected = [];
      SP.init({ ...dom, onSelect: (name) => selected.push(name) });
      SP.setItems(SAMPLE_ITEMS);
      SP.open();

      // Click a picker item button.
      const btn = dom.results.querySelector(".picker-item");
      expect(btn).toBeTruthy();
      btn.click();

      const raw = localStorage.getItem("txproj.recentContainers.v1");
      expect(raw).toBeTruthy();
      const recents = JSON.parse(raw);
      expect(Array.isArray(recents)).toBe(true);
      expect(recents.length).toBeGreaterThan(0);
    });

    it("duplicates move to top of recents", () => {
      const dom = buildPickerDom();
      SP.init({ ...dom, onSelect: () => {} });
      SP.setItems(SAMPLE_ITEMS);

      // Pre-seed recents via localStorage.
      localStorage.setItem(
        "txproj.recentContainers.v1",
        JSON.stringify(["Brazil", "France", "Texas"])
      );

      // Select "France" again.
      SP.open();
      const buttons = Array.from(dom.results.querySelectorAll(".picker-item"));
      const franceBtn = buttons.find(
        (b) => b.querySelector(".picker-item-name")?.textContent === "France"
      );
      expect(franceBtn).toBeTruthy();
      franceBtn.click();

      const recents = JSON.parse(localStorage.getItem("txproj.recentContainers.v1"));
      expect(recents[0]).toBe("France");
    });

    it("recents are capped at recentMax (10)", () => {
      const dom = buildPickerDom();
      SP.init({ ...dom, onSelect: () => {} });

      // Seed 12 items.
      const manyItems = Array.from({ length: 12 }, (_, i) => ({
        name: `Item${i}`,
        group: "custom"
      }));
      SP.setItems(manyItems);

      // Select all 12 — only the last 10 should remain.
      for (const item of manyItems) {
        SP.open();
        const buttons = Array.from(dom.results.querySelectorAll(".picker-item"));
        const btn = buttons.find(
          (b) => b.querySelector(".picker-item-name")?.textContent === item.name
        );
        if (btn) btn.click();
      }

      const recents = JSON.parse(localStorage.getItem("txproj.recentContainers.v1"));
      expect(recents.length).toBeLessThanOrEqual(10);
    });
  });

  describe("search rendering", () => {
    it("filters items by substring and sorts by name", () => {
      const dom = buildPickerDom();
      SP.init({ ...dom, onSelect: () => {} });
      SP.setItems(SAMPLE_ITEMS);
      SP.open();

      // Type a search query.
      dom.searchInput.value = "ra";
      dom.searchInput.dispatchEvent(new Event("input"));

      const names = Array.from(
        dom.results.querySelectorAll(".picker-item-name")
      ).map((el) => el.textContent);

      // "Brazil" and "France" both contain "ra" — should be sorted.
      expect(names).toEqual(["Brazil", "France"]);
    });

    it("shows 'No matches.' when search yields zero results", () => {
      const dom = buildPickerDom();
      SP.init({ ...dom, onSelect: () => {} });
      SP.setItems(SAMPLE_ITEMS);
      SP.open();

      dom.searchInput.value = "zzzznotfound";
      dom.searchInput.dispatchEvent(new Event("input"));

      expect(dom.results.textContent).toContain("No matches.");
    });
  });

  describe("escape/close behavior", () => {
    it("Escape key closes the modal when it is open", () => {
      const dom = buildPickerDom();
      SP.init({ ...dom, onSelect: () => {} });
      SP.setItems(SAMPLE_ITEMS);
      SP.open();

      expect(dom.modal.classList.contains("hidden")).toBe(false);

      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));

      expect(dom.modal.classList.contains("hidden")).toBe(true);
    });

    it("Escape key does nothing when modal is already closed", () => {
      const dom = buildPickerDom();
      SP.init({ ...dom, onSelect: () => {} });
      SP.setItems(SAMPLE_ITEMS);

      // Modal should start hidden.
      expect(dom.modal.classList.contains("hidden")).toBe(true);

      // Pressing Escape should not throw or change anything.
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      expect(dom.modal.classList.contains("hidden")).toBe(true);
    });

    it("backdrop click closes the modal", () => {
      const dom = buildPickerDom();
      SP.init({ ...dom, onSelect: () => {} });
      SP.setItems(SAMPLE_ITEMS);
      SP.open();

      expect(dom.modal.classList.contains("hidden")).toBe(false);

      dom.backdrop.click();

      expect(dom.modal.classList.contains("hidden")).toBe(true);
    });
  });

  it("setCurrent updates the label", () => {
    const dom = buildPickerDom();
    SP.init({ ...dom, onSelect: () => {} });
    SP.setCurrent("France");
    expect(dom.currentLabel.textContent).toBe("France");
  });
});
