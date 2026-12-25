// shape-picker.js

/* global */

window.TexasShapePicker = (function() {
    const state = {
        openButton: null,
        modal: null,
        backdrop: null,
        closeButton: null,
        searchInput: null,
        results: null,
        currentLabel: null,
        onSelect: null,
        items: [],
        currentName: null,
        recentKey: "txproj.recentContainers.v1",
        recentMax: 10,
        isOpen: false
    };

    function normalize(value) {
        return String(value || "").trim().toLowerCase();
    }

    function safeParseJson(text, fallback) {
        try {
            return JSON.parse(text);
        } catch {
            return fallback;
        }
    }

    function loadRecents() {
        try {
            const raw = localStorage.getItem(state.recentKey);
            const value = safeParseJson(raw || "[]", []);
            return Array.isArray(value) ? value.filter(v => typeof v === "string") : [];
        } catch {
            return [];
        }
    }

    function saveRecents(recents) {
        try {
            localStorage.setItem(state.recentKey, JSON.stringify(recents.slice(0, state.recentMax)));
        } catch {
            // Ignore storage errors (private mode, quota, etc).
        }
    }

    function pushRecent(name) {
        const trimmed = String(name || "").trim();
        if (!trimmed) return;
        const recents = loadRecents();
        const next = [trimmed, ...recents.filter(r => r !== trimmed)].slice(0, state.recentMax);
        saveRecents(next);
    }

    function setCurrent(name) {
        state.currentName = String(name || "").trim() || null;
        if (state.currentLabel) state.currentLabel.textContent = state.currentName || "Choose shape";
        if (state.isOpen) render();
    }

    function setItems(items) {
        state.items = Array.isArray(items) ? items.slice() : [];
        if (state.isOpen) render();
    }

    function close() {
        if (!state.modal) return;
        state.isOpen = false;
        state.modal.classList.add("hidden");
        state.modal.setAttribute("aria-hidden", "true");
        if (state.searchInput) state.searchInput.value = "";
    }

    function open() {
        if (!state.modal) return;
        state.isOpen = true;
        state.modal.classList.remove("hidden");
        state.modal.setAttribute("aria-hidden", "false");
        render();
        if (state.searchInput) {
            state.searchInput.focus();
            state.searchInput.select();
        }
    }

    function groupLabel(group) {
        if (group === "custom") return "Custom";
        if (group === "state") return "US States";
        if (group === "country") return "Countries";
        return "Other";
    }

    function buildItemButton(item) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "picker-item";
        if (state.currentName && item.name === state.currentName) btn.classList.add("current");

        const left = document.createElement("span");
        left.className = "picker-item-name";
        left.textContent = item.name;

        const right = document.createElement("span");
        right.className = "picker-item-meta";
        right.textContent = groupLabel(item.group);

        btn.appendChild(left);
        btn.appendChild(right);

        btn.addEventListener("click", () => {
            pushRecent(item.name);
            if (typeof state.onSelect === "function") state.onSelect(item.name);
            close();
        });

        return btn;
    }

    function buildSection(title, items) {
        if (!items.length) return null;

        const section = document.createElement("div");
        section.className = "picker-section";

        const header = document.createElement("div");
        header.className = "picker-section-title";
        header.textContent = title;
        section.appendChild(header);

        const list = document.createElement("div");
        list.className = "picker-section-list";
        items.forEach((item) => list.appendChild(buildItemButton(item)));
        section.appendChild(list);

        return section;
    }

    function renderEmpty(message) {
        if (!state.results) return;
        state.results.textContent = "";
        const el = document.createElement("div");
        el.className = "picker-empty";
        el.textContent = message;
        state.results.appendChild(el);
    }

    function render() {
        if (!state.results) return;

        const q = normalize(state.searchInput ? state.searchInput.value : "");
        state.results.textContent = "";

        const items = state.items || [];
        if (!items.length) {
            renderEmpty("No shapes loaded.");
            return;
        }

        if (q) {
            const matches = items
                .filter((it) => normalize(it.name).includes(q))
                .sort((a, b) => a.name.localeCompare(b.name));

            if (!matches.length) {
                renderEmpty("No matches.");
                return;
            }

            const section = buildSection(`Results (${matches.length})`, matches);
            if (section) state.results.appendChild(section);
            return;
        }

        const recents = loadRecents();
        const itemsByName = new Map(items.map((it) => [it.name, it]));
        const recentItems = recents.map((name) => itemsByName.get(name)).filter(Boolean);

        const custom = items.filter(it => it.group === "custom");
        const states = items.filter(it => it.group === "state");
        const countries = items.filter(it => it.group === "country");

        const recentSection = buildSection("Recent", recentItems);
        const customSection = buildSection("Custom", custom);
        const stateSection = buildSection("US States", states);
        const countrySection = buildSection("Countries", countries);

        [recentSection, customSection, stateSection, countrySection].forEach((sec) => {
            if (sec) state.results.appendChild(sec);
        });

        if (!state.results.childNodes.length) renderEmpty("No shapes available.");
    }

    function init(options) {
        state.openButton = options.openButton || null;
        state.modal = options.modal || null;
        state.backdrop = options.backdrop || null;
        state.closeButton = options.closeButton || null;
        state.searchInput = options.searchInput || null;
        state.results = options.results || null;
        state.currentLabel = options.currentLabel || null;
        state.onSelect = options.onSelect || null;

        if (state.openButton) state.openButton.addEventListener("click", open);
        if (state.closeButton) state.closeButton.addEventListener("click", close);
        if (state.backdrop) state.backdrop.addEventListener("click", close);

        if (state.searchInput) {
            state.searchInput.addEventListener("input", render);
            state.searchInput.addEventListener("keydown", (e) => {
                if (e.key === "Escape") close();
            });
        }

        document.addEventListener("keydown", (e) => {
            if (!state.isOpen) return;
            if (e.key === "Escape") close();
        });

        if (state.modal) {
            state.modal.classList.add("hidden");
            state.modal.setAttribute("aria-hidden", "true");
        }
    }

    return {
        init,
        open,
        close,
        setItems,
        setCurrent
    };
})();

