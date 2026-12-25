// weather.js

/* global */

window.TexasWeather = (function() {
    const cache = new Map();
    const ttlMs = 10 * 60 * 1000;
    let enabled = false;
    let provider = "auto";

    function setEnabled(flag) {
        enabled = !!flag;
    }

    function setProvider(value) {
        if (value === "noaa" || value === "open-meteo") provider = value;
        else provider = "auto";
    }

    function getProvider() {
        return provider;
    }

    function isEnabled() {
        return enabled;
    }

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function keyFor(lat, lon) {
        const clampedLat = clamp(lat, -90, 90);
        const clampedLon = clamp(lon, -180, 180);
        return `${clampedLat.toFixed(2)},${clampedLon.toFixed(2)}`;
    }

    function getLoadingHtml() {
        return `<div class="hover-weather"><div class="hover-weather-title">Weather</div><div class="hover-weather-body">Loading forecast...</div></div>`;
    }

    function escapeHtml(value) {
        return String(value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/\"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function formatError(message) {
        return `<div class="hover-weather"><div class="hover-weather-title">Weather</div><div class="hover-weather-body">${escapeHtml(message)}</div></div>`;
    }

    function formatSummary(summary) {
        if (!summary) return "";
        if (!summary.ok) return formatError(summary.error || "Weather unavailable.");
        const tempRaw = summary.temperature != null ? `${summary.temperature} ${summary.temperatureUnit}` : "n/a";
        const windRaw = summary.windSpeed || "n/a";
        const shortRaw = summary.shortForecast || "Forecast unavailable";
        const nameRaw = summary.name || "Now";
        const sourceRaw = summary.source || "Weather";
        const temp = escapeHtml(tempRaw);
        const wind = escapeHtml(windRaw);
        const short = escapeHtml(shortRaw);
        const name = escapeHtml(nameRaw);
        const source = escapeHtml(sourceRaw);
        return `<div class="hover-weather"><div class="hover-weather-title">Weather</div><div class="hover-weather-body"><div><strong>${name}</strong>: ${short}</div><div>Temp: ${temp}</div><div>Wind: ${wind}</div><div class="hover-weather-source">${source}</div></div></div>`;
    }

    function decodeOpenMeteoCode(code) {
        const map = {
            0: "Clear",
            1: "Mostly clear",
            2: "Partly cloudy",
            3: "Overcast",
            45: "Fog",
            48: "Rime fog",
            51: "Light drizzle",
            53: "Drizzle",
            55: "Dense drizzle",
            61: "Light rain",
            63: "Rain",
            65: "Heavy rain",
            71: "Light snow",
            73: "Snow",
            75: "Heavy snow",
            80: "Rain showers",
            81: "Rain showers",
            82: "Heavy rain showers",
            95: "Thunderstorm",
            96: "Thunderstorm + hail",
            99: "Thunderstorm + heavy hail"
        };
        if (!Number.isFinite(code)) return "Forecast unavailable";
        return map[code] || `Weather code ${code}`;
    }

    async function fetchNoaaSummary(lat, lon) {
        try {
            const pointRes = await fetch(`https://api.weather.gov/points/${lat},${lon}`, {
                headers: { "Accept": "application/geo+json" }
            });
            if (!pointRes.ok) {
                return { ok: false, error: "NOAA coverage is US-only for now." };
            }
            const pointData = await pointRes.json();
            const forecastUrl = pointData && pointData.properties ? pointData.properties.forecast : null;
            if (!forecastUrl) return { ok: false, error: "NOAA forecast unavailable." };
            const forecastRes = await fetch(forecastUrl, { headers: { "Accept": "application/geo+json" } });
            if (!forecastRes.ok) return { ok: false, error: "NOAA forecast unavailable." };
            const forecastData = await forecastRes.json();
            const periods = forecastData && forecastData.properties ? forecastData.properties.periods : null;
            const period = periods && periods.length ? periods[0] : null;
            if (!period) return { ok: false, error: "NOAA forecast unavailable." };
            return {
                ok: true,
                source: "NOAA NWS",
                name: period.name,
                temperature: period.temperature,
                temperatureUnit: period.temperatureUnit,
                windSpeed: period.windSpeed,
                shortForecast: period.shortForecast
            };
        } catch (err) {
            return { ok: false, error: "Weather lookup failed." };
        }
    }

    async function fetchOpenMeteoSummary(lat, lon) {
        try {
            const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,wind_speed_10m,weather_code&timezone=auto`;
            const response = await fetch(url, { headers: { "Accept": "application/json" } });
            if (!response.ok) return { ok: false, error: "Open-Meteo forecast unavailable." };
            const data = await response.json();
            const current = data && data.current ? data.current : null;
            if (!current) return { ok: false, error: "Open-Meteo forecast unavailable." };
            const units = data.current_units || {};
            const tempUnit = units.temperature_2m || "°C";
            const windUnit = units.wind_speed_10m || "";
            return {
                ok: true,
                source: "Open-Meteo",
                name: "Now",
                temperature: current.temperature_2m,
                temperatureUnit: tempUnit,
                windSpeed: windUnit ? `${current.wind_speed_10m} ${windUnit}` : `${current.wind_speed_10m}`,
                shortForecast: decodeOpenMeteoCode(current.weather_code)
            };
        } catch (err) {
            return { ok: false, error: "Weather lookup failed." };
        }
    }

    async function fetchSummary(lat, lon) {
        if (!enabled) return null;
        const safeLat = clamp(lat, -90, 90);
        const safeLon = clamp(lon, -180, 180);
        const cacheKey = `${provider}|${keyFor(safeLat, safeLon)}`;
        const now = Date.now();
        const cached = cache.get(cacheKey);
        if (cached && now - cached.time < ttlMs) return cached.value;
        let summary;
        if (provider === "noaa") {
            summary = await fetchNoaaSummary(safeLat, safeLon);
            if (!summary || !summary.ok) summary = { ok: false, error: summary && summary.error ? summary.error : "NOAA forecast unavailable." };
        } else if (provider === "open-meteo") {
            summary = await fetchOpenMeteoSummary(safeLat, safeLon);
            if (!summary || !summary.ok) summary = { ok: false, error: summary && summary.error ? summary.error : "Open-Meteo forecast unavailable." };
        } else {
            summary = await fetchNoaaSummary(safeLat, safeLon);
            if (!summary || !summary.ok) {
                const openMeteo = await fetchOpenMeteoSummary(safeLat, safeLon);
                if (openMeteo && openMeteo.ok) summary = openMeteo;
                else if (!summary || !summary.ok) summary = openMeteo || summary;
            }
        }
        cache.set(cacheKey, { time: now, value: summary });
        return summary;
    }

    async function getWeatherHtml(lat, lon) {
        const summary = await fetchSummary(lat, lon);
        return formatSummary(summary);
    }

    return {
        setEnabled,
        setProvider,
        getProvider,
        isEnabled,
        getLoadingHtml,
        getWeatherHtml
    };
})();
