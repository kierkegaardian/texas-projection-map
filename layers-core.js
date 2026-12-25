// layers-core.js

/* global d3, TexasLayerConfig */

window.TexasLayersCore = (function() {
    const state = {
        mapContainer: null,
        worldGroup: null,
        overlayGroups: {},
        worldData: null,
        tooltip: null,
        hoverInfo: null,
        skins: {},
        skinId: "classic",
        choropleths: {},
        choroplethId: "none",
        countryStats: null,
        countryByIso3: null,
        featureToggles: {
            rivers: false,
            lakes: false,
            roads: false,
            cities: false,
            peaks: false
        },
        lastWarpPath: null,
        onLegendUpdate: null,
        zoomScale: 1,
        viewport: null,
        lastCountryHtml: ""
    };

    function extractCountryStatsData() {
        if (typeof countryStatsData !== "undefined" && countryStatsData && countryStatsData.countries) {
            return countryStatsData.countries;
        }
        if (typeof window.countryStatsData !== "undefined" && window.countryStatsData && window.countryStatsData.countries) {
            return window.countryStatsData.countries;
        }
        return null;
    }

    function init(options) {
        state.mapContainer = options.mapContainer;
        state.containsPointer = options.containsPointer;
        state.worldGroup = options.worldGroup;
        state.overlayGroups = options.overlayGroups;
        state.worldData = options.worldData;
        state.tooltip = options.tooltip;
        state.hoverInfo = options.hoverInfo;
        state.skins = TexasLayerConfig.buildSkins();
        state.choropleths = TexasLayerConfig.buildChoropleths();
    }

    function setSkin(id) {
        state.skinId = id in state.skins ? id : "classic";
        const skin = state.skins[state.skinId];
        if (state.mapContainer) state.mapContainer.style.background = skin.water;
        applyCountryFill();
        state.worldGroup.selectAll(".country").attr("stroke", skin.border);
    }

    function getCurrentSkin() {
        return state.skins[state.skinId];
    }

    function setChoropleth(id) {
        state.choroplethId = id in state.choropleths ? id : "none";
        applyCountryFill();
        notifyLegend();
    }

    function setZoomScale(scale) {
        state.zoomScale = Number.isFinite(scale) ? scale : 1;
    }

    /** @param {{x: number, y: number, k: number, width: number, height: number}} viewport */
    function setViewport(viewport) {
        if (state.viewport?.k !== viewport.k) {
            const scale = Number.isFinite(viewport.k) && viewport.k > 0 ? viewport.k : 1;
            state.overlayGroups.peaks?.style("--peak-inverse-zoom", String(1 / scale));
        }
        state.viewport = viewport;
        window.TexasLayersOverlays?.setLineView(viewport);
    }

    async function ensureCountryStats() {
        if (state.countryStats) return;
        const embedded = extractCountryStatsData();
        if (embedded) {
            state.countryStats = embedded;
        } else {
            const response = await fetch("data/country_stats.json");
            const data = await response.json();
            state.countryStats = data.countries || {};
        }
        state.countryByIso3 = {};
        for (const [name, entry] of Object.entries(state.countryStats)) {
            if (entry.iso3) state.countryByIso3[entry.iso3] = entry;
        }
        buildChoroplethDomains();
    }

    function buildChoroplethDomains() {
        if (!state.countryStats) return;
        for (const key of Object.keys(state.choropleths)) {
            const choro = state.choropleths[key];
            if (!choro.key) continue;
            const values = [];
            for (const name of Object.keys(state.countryStats)) {
                const entry = state.countryStats[name];
                const value = entry[choro.key];
                if (typeof value === "number" && Number.isFinite(value)) values.push(value);
            }
            values.sort((a, b) => a - b);
            const min = values[0];
            const max = values[values.length - 1];
            choro.scale = d3.scaleSequential(choro.palette).domain([min, max]);
        }
    }

    function getCountryName(feature) {
        const props = feature.properties || {};
        return props.name || props.NAME || props.ADMIN || props.SOVEREIGNT;
    }

    function getCountryStat(feature) {
        if (!state.countryStats) return null;
        const name = getCountryName(feature);
        if (state.countryStats[name]) return state.countryStats[name];
        if (feature && feature.id && state.countryByIso3 && state.countryByIso3[feature.id]) {
            return state.countryByIso3[feature.id];
        }
        return null;
    }

    function getCountryFill(feature, index) {
        const skin = state.skins[state.skinId];
        const choropleth = state.choropleths[state.choroplethId];
        const colorIndex = Number.isFinite(index) ? index : (Number.isFinite(feature.__colorIndex) ? feature.__colorIndex : 0);
        if (!choropleth || !choropleth.key) return skin.fill(feature, colorIndex);
        const entry = getCountryStat(feature);
        const value = entry ? entry[choropleth.key] : null;
        if (typeof value !== "number" || !choropleth.scale) return "#2b2b2b";
        return choropleth.scale(value);
    }

    function applyCountryFill() {
        state.worldGroup.selectAll(".country").attr("fill", (d, i) => getCountryFill(d, i));
        window.dispatchEvent(new Event("txproj:country-appearance"));
    }

    function formatValue(value, choropleth) {
        if (typeof value !== "number") return "No data";
        const formatted = choropleth.format ? choropleth.format(value) : value;
        if (choropleth.suffix) return `${formatted} ${choropleth.suffix}`;
        return formatted;
    }

    function formatNumber(value, decimals) {
        if (typeof value !== "number") return "No data";
        const fmt = d3.format(`,.${decimals}f`);
        return fmt(value);
    }

    function formatStat(label, value, year, decimals, suffix) {
        if (typeof value !== "number") {
            return `<div class="hover-row"><span class="hover-label">${label}</span><span class="hover-value">No data</span></div>`;
        }
        const base = formatNumber(value, decimals);
        const suffixText = suffix ? ` ${suffix}` : "";
        const yearText = year ? ` (${year})` : "";
        return `<div class="hover-row"><span class="hover-label">${label}</span><span class="hover-value">${base}${suffixText}${yearText}</span></div>`;
    }

    function getHoverHtml(feature) {
        const name = getCountryName(feature);
        const entry = getCountryStat(feature);
        const choropleth = state.choropleths[state.choroplethId];
        if (entry) {
            const rows = [];
            if (choropleth && choropleth.key) {
                const value = entry[choropleth.key];
                const detail = formatValue(value, choropleth);
                const yearKey = choropleth.key ? `${choropleth.key}_year` : null;
                const year = entry && yearKey ? entry[yearKey] : null;
                const label = choropleth.label;
                rows.push(`<div class="hover-row"><span class="hover-label">${label}</span><span class="hover-value">${detail}${year ? ` (${year})` : ""}</span></div>`);
            }
            rows.push(formatStat("Population", entry.pop_total ?? entry.pop_est, entry.pop_total_year, 0, ""));
            rows.push(formatStat("GDP (USD M)", entry.gdp_md_est, null, 0, "M"));
            rows.push(formatStat("GDP per Capita", entry.gdp_per_capita, entry.gdp_per_capita_year, 0, "USD"));
            rows.push(formatStat("Land Area", entry.land_area, entry.land_area_year, 0, "km^2"));
            rows.push(formatStat("Pop Density", entry.pop_density, entry.pop_density_year, 0, "per km^2"));
            rows.push(formatStat("Life Expectancy", entry.life_expectancy, entry.life_expectancy_year, 1, "yrs"));
            rows.push(formatStat("Urban %", entry.urban_pct, entry.urban_pct_year, 0, "%"));
            rows.push(formatStat("Internet %", entry.internet_users, entry.internet_users_year, 0, "%"));
            return `<div class="hover-card"><div class="hover-title">${name}</div><div class="hover-grid">${rows.join("")}</div></div>`;
        }
        if (!choropleth || !choropleth.key) {
            return `<strong>${name}</strong><br>Original Area: ${Math.round(d3.geoArea(feature) * 6371 * 6371).toLocaleString()} km^2`;
        }
        const value = entry ? entry[choropleth.key] : null;
        const detail = formatValue(value, choropleth);
        const yearKey = choropleth.key ? `${choropleth.key}_year` : null;
        const year = entry && yearKey ? entry[yearKey] : null;
        const suffix = year ? ` (${year})` : "";
        return `<strong>${name}</strong><br>${choropleth.label}${suffix}: ${detail}`;
    }

    function getChoroplethInfo() {
        const choropleth = state.choropleths[state.choroplethId];
        if (!choropleth || !choropleth.key || !choropleth.scale) return null;
        const domain = choropleth.scale.domain();
        return {
            label: choropleth.label,
            min: domain[0],
            max: domain[1],
            format: choropleth.format,
            suffix: choropleth.suffix,
            scale: choropleth.scale
        };
    }

    function notifyLegend() {
        if (typeof state.onLegendUpdate !== "function") return;
        state.onLegendUpdate(getChoroplethInfo());
    }

    function setLegendCallback(fn) {
        state.onLegendUpdate = fn;
    }

    function setLastCountryHtml(html) {
        state.lastCountryHtml = html || "";
    }

    function getLastCountryHtml() {
        return state.lastCountryHtml;
    }

    function getState() {
        return state;
    }

    return {
        init,
        setLegendCallback,
        setSkin,
        getCurrentSkin,
        setChoropleth,
        setZoomScale,
        setViewport,
        ensureCountryStats,
        getCountryFill,
        getHoverHtml,
        getChoroplethInfo,
        applyCountryFill,
        notifyLegend,
        setLastCountryHtml,
        getLastCountryHtml,
        getState
    };
})();
