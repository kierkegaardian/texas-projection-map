// layers-config.js

/* global d3 */

// Reverse geocoding config (OSM Nominatim usage policy).
window.TEXAS_GEOCODE_URL = "https://nominatim.openstreetmap.org";
window.TEXAS_GEOCODE_CONTACT = "isoflavones@duck.com";

window.TexasLayerConfig = (function() {
    function paletteFill(colors) {
        return (d, i) => colors[i % colors.length];
    }

    function buildSkins() {
        return {
            classic: {
                label: "Country Colors",
                water: "#111",
                border: "#222",
                fill: (d, i) => d3.schemeCategory10[i % 10],
                hover: "#bf5700"
            },
            mono: {
                label: "Mono",
                water: "#0d0d0d",
                border: "#2a2a2a",
                fill: () => "#444",
                hover: "#bf5700"
            },
            pastel: {
                label: "Pastel",
                water: "#0f1720",
                border: "#263241",
                fill: (d, i) => d3.schemePastel1[i % d3.schemePastel1.length],
                hover: "#ffd166"
            },
            night: {
                label: "Night Lights",
                water: "#050505",
                border: "#1c1c1c",
                fill: () => "#222",
                hover: "#ffb703"
            },
            synthwave: {
                label: "Synthwave",
                water: "#12001a",
                border: "#2c003e",
                fill: paletteFill(["#ff2a6d", "#05d9e8", "#d1f7ff", "#7700a6", "#ff9f1c"]),
                hover: "#ff2a6d"
            },
            halloween: {
                label: "Halloween",
                water: "#0b0b0b",
                border: "#3a1c00",
                fill: paletteFill(["#ff7518", "#c75146", "#7f4f24", "#3d0c02", "#f9c74f"]),
                hover: "#ff9f1c"
            },
            christmas: {
                label: "Christmas",
                water: "#0b1b2b",
                border: "#264653",
                fill: paletteFill(["#d62828", "#e63946", "#2a9d8f", "#1d3557", "#f1faee"]),
                hover: "#e63946"
            },
            kwanzaa: {
                label: "Kwanzaa",
                water: "#0b0b0b",
                border: "#222",
                fill: paletteFill(["#e63946", "#2a9d8f", "#111111", "#f4d35e", "#f95738"]),
                hover: "#f4d35e"
            },
            easter: {
                label: "Easter",
                water: "#1b1f2a",
                border: "#3b3f4a",
                fill: paletteFill(["#ffadad", "#ffd6a5", "#fdffb6", "#caffbf", "#9bf6ff", "#bdb2ff", "#ffc6ff"]),
                hover: "#ffadad"
            },
            desert: {
                label: "Desert",
                water: "#1b1a16",
                border: "#5b4636",
                fill: paletteFill(["#e0b07e", "#c9875f", "#8f5e3b", "#d6c19a", "#b56b45"]),
                hover: "#e0b07e"
            },
            ocean: {
                label: "Ocean",
                water: "#061923",
                border: "#0f3750",
                fill: paletteFill(["#1b4965", "#5fa8d3", "#62b6cb", "#cae9ff", "#bee9e8"]),
                hover: "#5fa8d3"
            },
            neon: {
                label: "Neon",
                water: "#05050a",
                border: "#1d1d2a",
                fill: paletteFill(["#39ff14", "#f72585", "#7209b7", "#3a0ca3", "#4cc9f0"]),
                hover: "#39ff14"
            }
        };
    }

    function buildChoropleths() {
        return {
            none: {
                label: "None"
            },
            population: {
                label: "Population (est.)",
                key: "pop_est",
                palette: d3.interpolateYlGnBu,
                format: d3.format(",.0f")
            },
            gdp: {
                label: "GDP (est., USD millions)",
                key: "gdp_md_est",
                palette: d3.interpolateYlOrRd,
                format: d3.format(",.0f"),
                suffix: "M"
            },
            gdp_per_capita: {
                label: "GDP per Capita (USD)",
                key: "gdp_per_capita",
                palette: d3.interpolatePuBuGn,
                format: d3.format(",.0f")
            },
            precip: {
                label: "Avg Precipitation (mm/yr)",
                key: "precip_mm",
                palette: d3.interpolateBlues,
                format: d3.format(",.0f"),
                suffix: "mm"
            },
            co2_per_capita: {
                label: "CO2 per Capita (t/person)",
                key: "co2_per_capita",
                palette: d3.interpolateReds,
                format: d3.format(",.2f"),
                suffix: "t"
            },
            urban_pct: {
                label: "Urban Population (%)",
                key: "urban_pct",
                palette: d3.interpolatePuBu,
                format: d3.format(",.0f"),
                suffix: "%"
            },
            forest_pct: {
                label: "Forest Area (%)",
                key: "forest_pct",
                palette: d3.interpolateGreens,
                format: d3.format(",.0f"),
                suffix: "%"
            },
            life_expectancy: {
                label: "Life Expectancy (years)",
                key: "life_expectancy",
                palette: d3.interpolateRdYlGn,
                format: d3.format(",.1f"),
                suffix: "yrs"
            },
            internet_users: {
                label: "Internet Users (%)",
                key: "internet_users",
                palette: d3.interpolatePuRd,
                format: d3.format(",.0f"),
                suffix: "%"
            },
            pop_density: {
                label: "Population Density (per km^2)",
                key: "pop_density",
                palette: d3.interpolateOrRd,
                format: d3.format(",.0f")
            },
            land_area: {
                label: "Land Area (km^2)",
                key: "land_area",
                palette: d3.interpolateGreys,
                format: d3.format(",.0f"),
                suffix: "km^2"
            }
        };
    }

    return {
        buildSkins,
        buildChoropleths
    };
})();
