// pin-info.js

/* global TexasWeather */

window.TexasPin = (function() {
    const cache = new Map();
    const ttlMs = 10 * 60 * 1000;
    let clickToken = 0;
    let lastRequestAt = 0;
    let inFlight = false;
    let pendingCoords = null;
    let pendingResolvers = [];
    let lastState = null;
    const geocodeBaseUrl = (window.TEXAS_GEOCODE_URL || "https://nominatim.openstreetmap.org").replace(/\/$/, "");
    const geocodeContact = window.TEXAS_GEOCODE_CONTACT || "";
    if (!geocodeContact && geocodeBaseUrl.includes("nominatim")) {
        console.warn("TexasPin: set window.TEXAS_GEOCODE_CONTACT (email) or TEXAS_GEOCODE_URL (self-host) to satisfy Nominatim usage policy.");
    }

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function keyFor(lat, lon) {
        return `${lat.toFixed(2)},${lon.toFixed(2)}`;
    }

    function escapeHtml(value) {
        return String(value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/\"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function normalizePostal(postal) {
        if (!postal) return "";
        const cleaned = String(postal).split(";")[0].trim();
        return cleaned;
    }

    function pickPlace(address) {
        return address.city
            || address.town
            || address.village
            || address.hamlet
            || address.municipality
            || address.county
            || address.ocean
            || address.sea
            || address.state
            || address.region
            || "";
    }

    function parseLocation(data) {
        const address = data && data.address ? data.address : {};
        const countryCode = address.country_code ? address.country_code.toUpperCase() : "";
        const isUsOrCa = countryCode === "US" || countryCode === "CA";
        const place = pickPlace(address);
        const region = address.state_code || address.state || address.region || address.province || address.county || "";
        const country = address.country || "";
        const postal = normalizePostal(address.postcode || "");
        return {
            ok: true,
            place,
            region,
            country,
            countryCode,
            isUsOrCa,
            postal,
            source: "OpenStreetMap Nominatim"
        };
    }

    function setCache(key, value) {
        cache.set(key, { time: Date.now(), value });
        if (cache.size > 200) {
            const oldestKey = cache.keys().next().value;
            if (oldestKey) cache.delete(oldestKey);
        }
    }

    async function fetchReverse(coords) {
        const contactParam = geocodeContact ? `&email=${encodeURIComponent(geocodeContact)}` : "";
        const url = `${geocodeBaseUrl}/reverse?format=jsonv2&lat=${coords.lat}&lon=${coords.lon}&zoom=12&addressdetails=1${contactParam}`;
        try {
            const response = await fetch(url, { headers: { "Accept": "application/json" } });
            if (!response.ok) return { ok: false, error: `Location lookup unavailable (${response.status}).` };
            const data = await response.json();
            if (data && data.error) return { ok: false, error: data.error };
            const result = parseLocation(data || {});
            setCache(coords.cacheKey, result);
            return result;
        } catch (err) {
            return { ok: false, error: "Location lookup failed." };
        }
    }

    function scheduleReverse() {
        if (inFlight || !pendingCoords) return;
        inFlight = true;
        const waitMs = Math.max(0, 1000 - (Date.now() - lastRequestAt));
        setTimeout(async () => {
            const coords = pendingCoords;
            const resolvers = pendingResolvers;
            pendingCoords = null;
            pendingResolvers = [];
            lastRequestAt = Date.now();
            const result = coords ? await fetchReverse(coords) : { ok: false, error: "Location lookup unavailable." };
            resolvers.forEach(resolve => resolve(result));
            inFlight = false;
            if (pendingCoords) scheduleReverse();
        }, waitMs);
    }

    async function reverseGeocode(lat, lon) {
        const safeLat = clamp(lat, -90, 90);
        const safeLon = clamp(lon, -180, 180);
        const cacheKey = keyFor(safeLat, safeLon);
        const now = Date.now();
        const cached = cache.get(cacheKey);
        if (cached && now - cached.time < ttlMs) return cached.value;
        return new Promise(resolve => {
            pendingCoords = { lat: safeLat, lon: safeLon, cacheKey };
            pendingResolvers.push(resolve);
            scheduleReverse();
        });
    }

    function formatLocationLine(location) {
        if (!location) return "Locating...";
        if (!location.ok) return location.error || "Location unavailable";
        const parts = [];
        if (location.place) parts.push(location.place);
        if (location.region && location.region !== location.place) parts.push(location.region);
        if (!location.isUsOrCa && location.country) parts.push(location.country);
        if (parts.length) return parts.join(", ");
        return location.country || "Unknown";
    }

    function formatPostalLine(location) {
        if (!location || !location.ok || !location.isUsOrCa || !location.postal) return "";
        const label = location.countryCode === "US" ? "ZIP" : "Postal";
        return `${label} ${location.postal}`;
    }

    function emitPinState() {
        if (typeof window === "undefined" || typeof window.dispatchEvent !== "function") return;
        window.dispatchEvent(new CustomEvent("txproj:pin-updated", {
            detail: lastState
        }));
    }

    function formatCoordsHtml(lat, lon, location) {
        const latText = lat.toFixed(2);
        const lonText = lon.toFixed(2);
        const locationLine = formatLocationLine(location);
        const postalLine = formatPostalLine(location);
        const locationText = postalLine ? `${locationLine} (${postalLine})` : locationLine;
        return `Coordinates:<br>Lat: ${latText} deg, Lon: ${lonText} deg<br>Location: ${escapeHtml(locationText)}`;
    }

    function rowHtml(label, value) {
        return `<div class="hover-row"><span class="hover-label">${escapeHtml(label)}</span><span class="hover-value">${escapeHtml(value)}</span></div>`;
    }

    function buildPinHtml(lat, lon, location, weatherHtml, weatherEnabled) {
        const latText = `${lat.toFixed(2)}°`;
        const lonText = `${lon.toFixed(2)}°`;
        const rows = [];
        if (!location || !location.ok) {
            rows.push(rowHtml("Location", formatLocationLine(location)));
        } else {
            rows.push(rowHtml("Place", formatLocationLine(location)));
            const postalLine = formatPostalLine(location);
            if (postalLine) rows.push(rowHtml(location.countryCode === "US" ? "ZIP" : "Postal", location.postal));
            if (location.country && !location.isUsOrCa) rows.push(rowHtml("Country", location.country));
        }
        rows.push(rowHtml("Lat", latText));
        rows.push(rowHtml("Lon", lonText));
        if (location && location.ok && location.source) rows.push(rowHtml("Source", location.source));
        const card = `<div class="hover-card"><div class="hover-title">Pinned Location</div><div class="hover-grid">${rows.join("")}</div></div>`;
        if (!weatherEnabled) {
            return `${card}<div class="hover-weather"><div class="hover-weather-title">Weather</div><div class="hover-weather-body">Enable Live Weather to see conditions here.</div></div>`;
        }
        return `${card}${weatherHtml || ""}`;
    }

    async function update(coords, coordsInfo, pinInfo, knownLocation = null) {
        const token = ++clickToken;
        if (!coords || coords.length < 2) {
            lastState = null;
            emitPinState();
            if (coordsInfo) coordsInfo.html("Coordinates:<br>Unavailable");
            if (pinInfo) pinInfo.html("Tap the map to pin a place.");
            return;
        }
        const lon = coords[0];
        const lat = coords[1];
        const weatherEnabled = window.TexasWeather && TexasWeather.isEnabled();
        if (coordsInfo) coordsInfo.html(formatCoordsHtml(lat, lon, null));
        if (pinInfo) {
            const loadingWeather = weatherEnabled && window.TexasWeather ? TexasWeather.getLoadingHtml() : "";
            pinInfo.html(buildPinHtml(lat, lon, null, loadingWeather, weatherEnabled));
        }
        const weatherPromise = weatherEnabled && window.TexasWeather
            ? TexasWeather.getWeatherHtml(lat, lon).catch(() => "")
            : Promise.resolve("");
        const [location, weatherHtml] = await Promise.all([
            knownLocation ? Promise.resolve(knownLocation) : reverseGeocode(lat, lon),
            weatherPromise
        ]);
        if (token !== clickToken) return;
        lastState = {
            lat,
            lon,
            location,
            placeLabel: location.ok ? formatLocationLine(location) : "",
            postalLabel: formatPostalLine(location)
        };
        emitPinState();
        if (coordsInfo) coordsInfo.html(formatCoordsHtml(lat, lon, location));
        if (pinInfo) pinInfo.html(buildPinHtml(lat, lon, location, weatherHtml, weatherEnabled));
    }

    function getLastState() {
        return lastState;
    }

    return {
        update,
        getLastState
    };
})();
