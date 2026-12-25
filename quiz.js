// quiz.js
//
// Lightweight local quiz modes for geography learning. No logins, no cloud.

/* global d3 */

window.TexasQuiz = (function() {
    const PROMPT_IDLE = "Choose a practice mode, then press Start.";
    const PROMPT_PRESS_START = "Press Start to begin.";

    const STORAGE_ALL_TIME_BEST_STREAK = "txproj.quiz.allTimeBestStreak.v1";
    const RETRY_DELAY_MIN = 4;
    const RETRY_DELAY_MAX = 7;
    const FEEDBACK_ADVANCE_LOCK_MOBILE_MS = 420;
    const FEEDBACK_ADVANCE_LOCK_DESKTOP_MS = 120;

    const {country:getCountryFlagUrl,state:getStateFlagUrl,stateCode:getStateCode,render:renderFlagPanel} = window.TexasQuizFlags;

    function escapeHtml(value) {
        return String(value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/\"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function readNumberFromStorage(key, fallback = 0) {
        try {
            const raw = localStorage.getItem(key);
            const parsed = Number(raw);
            return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
        } catch (_) {
            return fallback;
        }
    }

    function writeNumberToStorage(key, value) {
        try {
            localStorage.setItem(key, String(value));
        } catch (_) {
            // Ignore storage errors (private mode, quota, etc).
        }
    }

    function isPhoneLikeViewport() {
        if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
        const narrow = window.matchMedia("(max-width: 720px)").matches;
        const coarse = window.matchMedia("(pointer: coarse)").matches;
        return narrow || coarse;
    }

    function getCountryName(feature) {
        const props = feature && feature.properties ? feature.properties : {};
        return props.name || props.NAME || props.ADMIN || props.SOVEREIGNT || "Unknown";
    }

    function getCityName(feature) {
        const props = feature && feature.properties ? feature.properties : {};
        return props.name || props.nameascii || "City";
    }

    function getCityCountry(feature) {
        const props = feature && feature.properties ? feature.properties : {};
        return props.adm0name || props.sov0name || props.adm0_a3 || "Unknown";
    }

    function haversineKm(a, b) {
        if (!a || !b) return Infinity;
        const [lon1, lat1] = a;
        const [lon2, lat2] = b;
        const toRad = (deg) => (deg * Math.PI) / 180;
        const dLat = toRad(lat2 - lat1);
        const dLon = toRad(lon2 - lon1);
        const rLat1 = toRad(lat1);
        const rLat2 = toRad(lat2);
        const sinDLat = Math.sin(dLat / 2);
        const sinDLon = Math.sin(dLon / 2);
        const h = sinDLat * sinDLat + Math.cos(rLat1) * Math.cos(rLat2) * sinDLon * sinDLon;
        const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
        return 6371 * c;
    }

    function countyName(feature) {
        const props = feature && feature.properties ? feature.properties : {};
        return props.COUNTY || props.name || "County";
    }

    function createEngine() {
        const state = {
            worldData: null,
            citiesData: null,
            cityLoadError: '',
            countyLoadError: '',
            usStatesData: null,
            txCountiesData: null,
            quizLayer: null,

            setCountryHighlights: null,
            clearOverlays: null,
            setTxCountiesEnabled: null,

            context: {
                viewMode: "warped",
                containerName: "Texas",
                containerProjection: null,
                mapProjection: null,
                isWarpLike: true,
                zoomScale: 1,
                hudPromptOverride: "",
                hudHintOverride: ""
            },
            projector: null,

            // State machine.
            active: false,
            phase: "idle", // idle | question | feedback
            mode: "off",
            target: null,
            questionCount: 0,
            mixedLastSubmode: null,
            feedbackAdvanceReadyAtMs: 0,

            // UI state (strings only). Rendering is handled by a UI adapter.
            uiState: {
                promptText: PROMPT_IDLE,
                feedbackHtml: "",
                flagUrl: "",
                flagAlt: "",
                flagText: ""
            },

            stats: {
                correct: 0,
                total: 0,
                streak: 0,
                bestStreak: 0,
                allTimeBestStreak: readNumberFromStorage(STORAGE_ALL_TIME_BEST_STREAK, 0)
            },
            timers: {
                autoNext: null
            },
            pools: {
                countries: [],
                countryCumWeights: [],
                bigCities: [],
                notebookPins: [],
                usStates: []
            },
            retryQueues: {
                countries: [],
                cities: [],
                notebookPins: [],
                countySwap: [],
                usStates: []
            }
        };

        let geometry = window.TexasQuizGeometry.create(null);
        const listeners = new Set();

        function clearTimer(name) {
            const t = state.timers[name];
            if (t) clearTimeout(t);
            state.timers[name] = null;
        }

        function notify() {
            const view = getView();
            listeners.forEach((fn) => {
                try { fn(view); } catch (_) { /* ignore UI listener errors */ }
            });
        }

        function subscribe(fn) {
            listeners.add(fn);
            fn(getView());
            return () => listeners.delete(fn);
        }

        function getScoreText() {
            if (!state.active) return "";
            const { correct, total, streak, bestStreak, allTimeBestStreak } = state.stats;
            return `Score: ${correct}/${total} | Streak: ${streak} (best ${bestStreak}, all-time ${allTimeBestStreak})`;
        }

        function getView() {
            const needsCityData=['find-city','county-swap','mixed'].includes(state.mode)&&!state.citiesData;
            const needsCountyData = state.mode === "county-swap" && !state.txCountiesData;
            const hasModeData = state.mode !== "notebook-pins" || state.pools.notebookPins.length > 0;
            const canStart = state.active || (state.mode !== "off" && hasModeData&&!needsCityData&&!needsCountyData);
            const promptText=needsCityData?(state.cityLoadError?'City data unavailable. Retry to start this practice.':'Loading city data…'):needsCountyData?(state.countyLoadError?'County data unavailable. Retry to start this practice.':'Loading Texas counties…'):state.uiState.promptText;
            const hudPromptText = state.context.hudPromptOverride || promptText || "";
            let hudHintText = state.context.hudHintOverride || "";
            if (!hudHintText) {
                if (!state.active) hudHintText = "Tap Start in the menu to begin.";
                else if (state.phase === "feedback") hudHintText = "Tap map for next question.";
                else hudHintText = "Tap map to answer.";
            }
            return {
                active: state.active,
                mode: state.mode,
                phase: state.phase,
                startLabel: state.active ? "Stop" : "Start",
                canStart,
                canSkip: state.active,
                promptText,
                needsCityData,
                needsCountyData,
                countyDataError: needsCountyData ? state.countyLoadError : '',
                cityDataError:needsCityData?state.cityLoadError:'',
                hudPromptText,
                hudHintText,
                feedbackHtml: state.uiState.feedbackHtml,
                scoreText: getScoreText(),
                flagUrl: state.uiState.flagUrl || "",
                flagAlt: state.uiState.flagAlt || "",
                flagText: state.uiState.flagText || "",
                bestStreak: state.stats.bestStreak,
                allTimeBestStreak: state.stats.allTimeBestStreak
            };
        }

        function setPrompt(text) {
            state.uiState.promptText = text || "";
        }

        function setFeedback(html) {
            state.uiState.feedbackHtml = html || "";
        }

        function setFlag(flagUrl = "", flagAlt = "", flagText = "") {
            state.uiState.flagUrl = flagUrl || "";
            state.uiState.flagAlt = flagAlt || "";
            state.uiState.flagText = flagText || "";
        }

        function setFeedbackPhase() {
            state.phase = "feedback";
            state.feedbackAdvanceReadyAtMs = Date.now() + (isPhoneLikeViewport() ? FEEDBACK_ADVANCE_LOCK_MOBILE_MS : FEEDBACK_ADVANCE_LOCK_DESKTOP_MS);
        }

        function pulseFeedback(correct) {
            try {
                if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
                if (correct) navigator.vibrate(14);
                else navigator.vibrate([24, 30, 24]);
            } catch (_) {
                // Ignore unsupported vibration implementations.
            }
        }

        function updateStreakForAnswer(correct) {
            if (correct) {
                state.stats.correct += 1;
                state.stats.streak += 1;
                state.stats.bestStreak = Math.max(state.stats.bestStreak, state.stats.streak);
                if (state.stats.streak > state.stats.allTimeBestStreak) {
                    state.stats.allTimeBestStreak = state.stats.streak;
                    writeNumberToStorage(STORAGE_ALL_TIME_BEST_STREAK, state.stats.allTimeBestStreak);
                }
            } else {
                state.stats.streak = 0;
            }
        }

        function cityThresholdKmForZoom(zoomScale) {
            const z = Number.isFinite(zoomScale) && zoomScale > 0 ? zoomScale : state.context.zoomScale;
            const raw = 220 / Math.sqrt(Math.max(0.35, z || 1));
            return Math.max(80, Math.min(420, raw));
        }

        function queueForTargetType(type) {
            if (type === "country") return state.retryQueues.countries;
            if (type === "city") return state.retryQueues.cities;
            if (type === "notebook-pin") return state.retryQueues.notebookPins;
            if (type === "county-swap") return state.retryQueues.countySwap;
            if (type === "us-state") return state.retryQueues.usStates;
            return null;
        }

        function retryKeyForTarget(target) {
            if (!target || !target.type) return null;
            if (target.type === "country") return `country:${target.name || ""}`;
            if (target.type === "city") {
                const coords = target.feature && target.feature.geometry && target.feature.geometry.coordinates;
                const lon = coords && Number.isFinite(coords[0]) ? coords[0].toFixed(4) : "nan";
                const lat = coords && Number.isFinite(coords[1]) ? coords[1].toFixed(4) : "nan";
                return `city:${target.name || ""}:${target.country || ""}:${lon},${lat}`;
            }
            if (target.type === "notebook-pin") {
                const coords = target.feature && target.feature.geometry && target.feature.geometry.coordinates;
                const lon = coords && Number.isFinite(coords[0]) ? coords[0].toFixed(4) : "nan";
                const lat = coords && Number.isFinite(coords[1]) ? coords[1].toFixed(4) : "nan";
                return `notebook-pin:${target.name || ""}:${lon},${lat}`;
            }
            if (target.type === "county-swap") {
                return `county-swap:${target.name || ""}:${target.country || ""}:${target.city?.geometry?.coordinates?.join(",") || ""}`;
            }
            if (target.type === "us-state") {
                return `us-state:${target.name || ""}:${target.code || ""}`;
            }
            return null;
        }

        function enqueueRetry(target) {
            const queue = queueForTargetType(target && target.type);
            if (!queue || !target) return;
            const key = retryKeyForTarget(target);
            if (!key) return;
            if (queue.some((entry) => entry.key === key)) return;
            const delay = RETRY_DELAY_MIN + Math.floor(Math.random() * (RETRY_DELAY_MAX - RETRY_DELAY_MIN + 1));
            queue.push({ key, dueAt: state.questionCount + delay, target });
        }

        function pickRetry(type) {
            const queue = queueForTargetType(type);
            if (!queue || !queue.length) return null;
            const idx = queue.findIndex((entry) => entry.dueAt <= state.questionCount);
            if (idx < 0) return null;
            const [entry] = queue.splice(idx, 1);
            if (!entry || !entry.target) return null;
            return { ...entry.target, fromRetry: true };
        }

        function buildCountryPool() {
            state.pools.countries = [];
            state.pools.countryCumWeights = [];
            if (!state.worldData || !state.worldData.features) return;
            let total = 0;
            for (const f of state.worldData.features) {
                const name = getCountryName(f);
                if (!name || name === "Unknown") continue;
                if (name.toLowerCase().includes("antarctica")) continue;
                const area = d3.geoArea(f);
                const weight = Math.max(0.025, Math.pow(Math.max(0, area), 0.35));
                total += weight;
                state.pools.countries.push({ feature: f, weight, name });
                state.pools.countryCumWeights.push(total);
            }
        }

        function pickWeightedCountry() {
            const pool = state.pools.countries;
            const cum = state.pools.countryCumWeights;
            if (!pool.length || !cum.length) return null;
            const total = cum[cum.length - 1];
            if (!Number.isFinite(total) || total <= 0) return pool[Math.floor(Math.random() * pool.length)];
            const r = Math.random() * total;
            let lo = 0;
            let hi = cum.length - 1;
            while (lo < hi) {
                const mid = (lo + hi) >> 1;
                if (r <= cum[mid]) hi = mid;
                else lo = mid + 1;
            }
            return pool[lo] || null;
        }

        function buildCityPool() {
            state.pools.bigCities = [];
            if (!state.citiesData || !state.citiesData.features) return;
            for (const f of state.citiesData.features) {
                const props = f.properties || {};
                const coords = f.geometry && f.geometry.coordinates ? f.geometry.coordinates : null;
                const name = getCityName(f);
                if (!coords || coords.length < 2) continue;
                if (!name) continue;
                const scalerank = Number.isFinite(props.scalerank) ? props.scalerank : 10;
                const pop = Number.isFinite(props.pop_max) ? props.pop_max : 0;
                if (scalerank > 4) continue;
                if (pop > 0 && pop < 120000) continue;
                state.pools.bigCities.push(f);
            }
        }

        function pickRandomCity() {
            const pool = state.pools.bigCities;
            if (!pool.length) return null;
            return pool[Math.floor(Math.random() * pool.length)];
        }

        function pickRandomNotebookPin() {
            const pool = state.pools.notebookPins;
            if (!pool.length) return null;
            return pool[Math.floor(Math.random() * pool.length)];
        }

        function buildUsStatePool() {
            state.pools.usStates = [];
            if (!state.usStatesData || !state.usStatesData.features) return;
            for (const f of state.usStatesData.features) {
                const props = f.properties || {};
                const name = props.name || "";
                if (!name) continue;
                const code = getStateCode(f);
                if (!code) continue;
                state.pools.usStates.push({ feature: f, name, code });
            }
        }

        function pickRandomUsState() {
            const pool = state.pools.usStates;
            if (!pool.length) return null;
            return pool[Math.floor(Math.random() * pool.length)];
        }

        function findCountryAtLonLat(lonLat) {
            if (!lonLat || !state.worldData || !state.worldData.features) return null;
            for (const f of state.worldData.features) {
                try {
                    if (d3.geoContains(f, lonLat)) return f;
                } catch (_) {
                    // Ignore invalid polygons.
                }
            }
            return null;
        }

        function findTxCountyAtLonLat(lonLat) {
            if (!lonLat || !state.txCountiesData || !state.txCountiesData.features) return null;
            for (const f of state.txCountiesData.features) {
                try {
                    if (d3.geoContains(f, lonLat)) return f;
                } catch (_) {
                    // Ignore invalid polygons.
                }
            }
            return null;
        }

        function findUsStateAtLonLat(lonLat) {
            if (!lonLat || !state.usStatesData || !state.usStatesData.features) return null;
            for (const f of state.usStatesData.features) {
                try {
                    if (d3.geoContains(f, lonLat)) return f;
                } catch (_) {
                    // Ignore invalid polygons.
                }
            }
            return null;
        }

        function drawProjectedFeature(feature, className) {
            geometry.features([feature], className);
        }

        function drawUsStateOutlines() {
            geometry.features(state.usStatesData?.features || [], "quiz-us-state-outline");
        }

        function clearOverlays() {
            clearTimer("autoNext");
            geometry.clear();
            if (typeof state.clearOverlays === "function") state.clearOverlays();
        }

        function refreshCountyTarget() {
            const target = state.target;
            if (!target || target.type !== "county-swap") return;
            const coords = target.city.geometry.coordinates;
            Object.assign(target, window.TexasQuizGeometry.landing(coords, state.projector,
                state.context.containerProjection, findTxCountyAtLonLat));
            target.countyLabel = target.county ? countyName(target.county) : "Outside Texas";
            geometry.marker(coords, "target");
        }

        function canRunCountySwap() {
            if (!state.context.isWarpLike) return false;
            if (state.context.containerName !== "Texas") return false;
            if (!state.context.containerProjection) return false;
            if (!state.projector) return false;
            if (!state.txCountiesData || !state.txCountiesData.features) return false;
            if (!state.citiesData || !state.citiesData.features) return false;
            return true;
        }

        function scheduleNextQuestion(delayMs) {
            clearTimer("autoNext");
            state.timers.autoNext = setTimeout(() => nextQuestion(), delayMs);
        }

        function answerFindCountry(worldLonLat) {
            const target = state.target;
            if (!target) return;
            const clicked = findCountryAtLonLat(worldLonLat);
            const clickedName = clicked ? getCountryName(clicked) : null;
            const correct = clicked && clicked === target.feature;
            state.stats.total += 1;
            updateStreakForAnswer(correct);
            if (correct) {
                setFeedback(`<strong>Correct.</strong> ${escapeHtml(target.name)}`);
            } else {
                enqueueRetry(target);
                const got = clickedName ? escapeHtml(clickedName) : "Water/unknown";
                setFeedback(`<strong>Not quite.</strong> You clicked: ${got}<br>Answer: ${escapeHtml(target.name)}`);
            }
            pulseFeedback(correct);
            if (typeof state.setCountryHighlights === "function") state.setCountryHighlights(target.feature, clicked);
            setFeedbackPhase();
            notify();
            scheduleNextQuestion(correct ? 900 : 1300);
        }

        function answerFindCity(payload) {
            const target = state.target;
            if (!target || !target.feature) return;
            const coords = target.feature.geometry && target.feature.geometry.coordinates ? target.feature.geometry.coordinates : null;
            if (!coords || coords.length < 2) return;

            const worldLonLat = payload.worldLonLat;
            const thresholdKm = cityThresholdKmForZoom(payload.zoomScale);

            if (!worldLonLat) {
                state.stats.total += 1;
                state.stats.streak = 0;
                enqueueRetry(target);
                setFeedback("<strong>Try again.</strong> Click on the map (a valid lat/lon is required).");
                pulseFeedback(false);
                setFeedbackPhase();
                notify();
                scheduleNextQuestion(900);
                return;
            }

            const distKm = haversineKm(worldLonLat, coords);
            const correct = distKm <= thresholdKm;
            const targetDetail = target.type === "notebook-pin" ? "" : ` (${escapeHtml(target.country)})`;
            state.stats.total += 1;
            updateStreakForAnswer(correct);
            if (correct) {
                setFeedback(`<strong>Correct.</strong> ${escapeHtml(target.name)}${targetDetail}<br>Distance: ${distKm.toFixed(0)} km`);
            } else {
                enqueueRetry(target);
                setFeedback(`<strong>Close-ish.</strong> ${escapeHtml(target.name)}${targetDetail} is ${distKm.toFixed(0)} km away (need <= ${thresholdKm.toFixed(0)} km).`);
            }
            pulseFeedback(correct);

            geometry.marker(coords, "target");
            geometry.marker(worldLonLat, "guess");
            geometry.line(worldLonLat, coords);
            setFeedbackPhase();
            notify();
            scheduleNextQuestion(correct ? 900 : 1400);
        }

        function answerCountySwap(containerLonLat) {
            const target = state.target;
            if (!target || target.type !== "county-swap") return;
            if (!target.county) {
                setFeedback("This city lands outside Texas in the current map setup. Adjust the map or press Skip.");
                notify();
                return;
            }
            const clickedCounty = findTxCountyAtLonLat(containerLonLat);
            const correct = clickedCounty && clickedCounty === target.county;
            state.stats.total += 1;
            updateStreakForAnswer(correct);
            if (correct) {
                setFeedback(`<strong>Correct.</strong> ${escapeHtml(target.countyLabel)}`);
            } else {
                enqueueRetry(target);
                const got = clickedCounty ? escapeHtml(countyName(clickedCounty)) : "Outside Texas";
                setFeedback(`<strong>Nope.</strong> You clicked: ${got}<br>Answer: ${escapeHtml(target.countyLabel)}`);
            }
            pulseFeedback(correct);
            geometry.features([target.county], "quiz-county-outline", true);
            // Keep the scored landing in Texas coordinates throughout feedback.
            geometry.marker(target.lonLat, "target", true);
            setFeedbackPhase();
            notify();
            scheduleNextQuestion(correct ? 900 : 1500);
        }

        function answerUsState(worldLonLat) {
            const target = state.target;
            if (!target || target.type !== "us-state") return;
            const clickedState = findUsStateAtLonLat(worldLonLat);
            const clickedName = clickedState && clickedState.properties ? clickedState.properties.name : null;
            const correct = clickedState && clickedState === target.feature;
            state.stats.total += 1;
            updateStreakForAnswer(correct);

            if (correct) {
                setFeedback(`<strong>Correct.</strong> ${escapeHtml(target.name)}`);
            } else {
                enqueueRetry(target);
                const got = clickedName ? escapeHtml(clickedName) : "Water/unknown";
                setFeedback(`<strong>Not quite.</strong> You clicked: ${got}<br>Answer: ${escapeHtml(target.name)}`);
            }
            pulseFeedback(correct);
            drawUsStateOutlines();
            drawProjectedFeature(target.feature, "quiz-us-state-target");
            if (clickedState && clickedState !== target.feature) {
                drawProjectedFeature(clickedState, "quiz-us-state-clicked");
            }
            setFeedbackPhase();
            notify();
            scheduleNextQuestion(correct ? 1000 : 1500);
        }

        function answerFromTargetType(payload) {
            if (!state.target || !state.target.type) return;
            if (state.target.type === "country") answerFindCountry(payload.worldLonLat);
            else if (state.target.type === "city" || state.target.type === "notebook-pin") answerFindCity(payload);
            else if (state.target.type === "county-swap") answerCountySwap(payload.containerLonLat);
            else if (state.target.type === "us-state") answerUsState(payload.worldLonLat);
        }

        function pickMixedSubmode() {
            const candidates = ["find-country", "find-city", "flag-country"];
            if (state.usStatesData && Array.isArray(state.usStatesData.features) && state.usStatesData.features.length) {
                candidates.push("flag-us-state");
            }
            if (candidates.length < 2) return candidates[0] || "find-country";
            const randomPick = candidates[Math.floor(Math.random() * candidates.length)];
            if (randomPick !== state.mixedLastSubmode) return randomPick;
            return candidates.find((m) => m !== state.mixedLastSubmode) || randomPick;
        }

        function mixedPromptLabel(submode) {
            if (submode === "find-country") return "Country";
            if (submode === "find-city") return "City";
            if (submode === "flag-country") return "Flag Country";
            if (submode === "flag-us-state") return "Flag State";
            return "Challenge";
        }

        const modes = {
            "find-country": {
                id: "find-country",
                nextQuestion: () => {
                    const replay = pickRetry("country");
                    const picked = replay || (() => {
                        const base = pickWeightedCountry();
                        if (!base) return null;
                        return { type: "country", feature: base.feature, name: base.name, fromRetry: false };
                    })();
                    if (!picked) {
                        setPrompt("Quiz unavailable (no country data).");
                        setFeedback("");
                        state.target = null;
                        return;
                    }
                    state.target = { type: "country", feature: picked.feature, name: picked.name };
                    setFlag("", "", "");
                    setPrompt(`Click: ${picked.name}`);
                    setFeedback(picked.fromRetry ? "Retry from a recent miss." : "Tip: use the distortion controls to move things into Texas.");
                },
                handleMapClick: (payload) => answerFromTargetType(payload)
            },
            "find-city": {
                id: "find-city",
                nextQuestion: () => {
                    const replay = pickRetry("city");
                    const cityTarget = replay || (() => {
                        const city = pickRandomCity();
                        if (!city) return null;
                        const name = getCityName(city);
                        const country = getCityCountry(city);
                        return { type: "city", feature: city, name, country, fromRetry: false };
                    })();
                    if (!cityTarget) {
                        setPrompt("Quiz unavailable (no city pool).");
                        setFeedback("");
                        state.target = null;
                        return;
                    }
                    state.target = { type: "city", feature: cityTarget.feature, name: cityTarget.name, country: cityTarget.country };
                    setFlag("", "", "");
                    setPrompt(`Click near: ${cityTarget.name} (${cityTarget.country})`);
                    setFeedback(cityTarget.fromRetry ? "Retry from a recent miss." : "You can zoom in for precision. Your click is judged by distance.");
                },
                handleMapClick: (payload) => answerFromTargetType(payload)
            },
            "notebook-pins": {
                id: "notebook-pins",
                nextQuestion: () => {
                    const replay = pickRetry("notebook-pin");
                    const picked = replay || pickRandomNotebookPin();
                    if (!picked) {
                        setPrompt("Save a Field Notebook pin with coordinates before starting this quiz.");
                        setFeedback("");
                        state.target = null;
                        return;
                    }
                    state.target = {
                        type: "notebook-pin",
                        feature: picked.feature,
                        name: picked.name
                    };
                    setFlag("", "", "");
                    setPrompt(`Click near your saved pin: ${picked.name}`);
                    setFeedback(picked.fromRetry ? "Retry from a recent miss." : "This question uses only pins saved for the active learner.");
                },
                handleMapClick: (payload) => answerFromTargetType(payload)
            },
            "county-swap": {
                id: "county-swap",
                nextQuestion: () => {
                    if (typeof state.setTxCountiesEnabled === "function") state.setTxCountiesEnabled(true);
                    if (!canRunCountySwap()) {
                        state.target = null;
                        setPrompt("County Swap requires: View Mode = Warped/Satellite/Topo2D and Container = Texas.");
                        setFeedback("Switch to the Texas container and a warp-like view mode, then press Start again.");
                        return;
                    }

                    const replay = pickRetry("county-swap");
                    const city = replay?.city || pickRandomCity();
                    if (!city) {
                        setPrompt("Quiz unavailable (no city pool).");
                        setFeedback("");
                        state.target = null;
                        return;
                    }
                    const coords = city.geometry && city.geometry.coordinates ? city.geometry.coordinates : null;
                    if (!coords || coords.length < 2) {
                        setPrompt("Quiz unavailable (city missing coordinates).");
                        setFeedback("");
                        state.target = null;
                        return;
                    }
                    const name = getCityName(city);
                    const country = getCityCountry(city);
                    state.target = { type: "county-swap", city, name, country };
                    refreshCountyTarget();
                    setFlag("", "", "");
                    setPrompt(`County Swap: Which Texas county contains ${name} (${country})?`);
                    setFeedback(state.target.county ? "Click the county. The marker shows where the city landed." : "This city lands outside Texas in the current map setup. Adjust the map or press Skip.");
                },
                handleMapClick: (payload) => answerFromTargetType(payload)
            },
            "flag-country": {
                id: "flag-country",
                nextQuestion: () => {
                    const replay = pickRetry("country");
                    const picked = replay || (() => {
                        const base = pickWeightedCountry();
                        if (!base) return null;
                        return { type: "country", feature: base.feature, name: base.name, fromRetry: false };
                    })();
                    if (!picked) {
                        setPrompt("Quiz unavailable (no country data).");
                        setFlag("", "", "");
                        setFeedback("");
                        state.target = null;
                        return;
                    }
                    const flagUrl = getCountryFlagUrl(picked.feature);
                    state.target = { type: "country", feature: picked.feature, name: picked.name };
                    setFlag(flagUrl, `Flag of ${picked.name}`, "🏳️");
                    setPrompt("Find this flag's country.");
                    setFeedback(picked.fromRetry ? "Retry from a recent miss." : "Tap the country that matches the flag.");
                },
                handleMapClick: (payload) => answerFromTargetType(payload)
            },
            "flag-us-state": {
                id: "flag-us-state",
                nextQuestion: () => {
                    const replay = pickRetry("us-state");
                    const picked = replay || (() => {
                        const base = pickRandomUsState();
                        if (!base) return null;
                        return { type: "us-state", feature: base.feature, name: base.name, code: base.code, fromRetry: false };
                    })();
                    if (!picked) {
                        setPrompt("Quiz unavailable (no U.S. state data).");
                        setFlag("", "", "");
                        setFeedback("");
                        state.target = null;
                        return;
                    }

                    state.target = { type: "us-state", feature: picked.feature, name: picked.name, code: picked.code };
                    const flagUrl = getStateFlagUrl(picked.feature);
                    setFlag(flagUrl, `Flag of ${picked.name}`, "🇺🇸");
                    drawUsStateOutlines();
                    setPrompt("Find this U.S. state.");
                    setFeedback(picked.fromRetry ? "Retry from a recent miss." : "Tap the matching U.S. state on the map.");
                },
                handleMapClick: (payload) => answerFromTargetType(payload)
            },
            mixed: {
                id: "mixed",
                nextQuestion: () => {
                    const submode = pickMixedSubmode();
                    state.mixedLastSubmode = submode;
                    const handler = modes[submode];
                    if (!handler) {
                        state.target = null;
                        setPrompt("Mixed mode unavailable.");
                        setFeedback("");
                        return;
                    }
                    handler.nextQuestion();
                    if (!state.target) return;
                    const label = mixedPromptLabel(submode);
                    setPrompt(`Mixed • ${label}: ${state.uiState.promptText}`);
                },
                handleMapClick: (payload) => answerFromTargetType(payload)
            }
        };

        function getModeHandler() {
            return modes[state.mode] || null;
        }

        function nextQuestion() {
            clearOverlays();
            state.phase = "question";
            state.feedbackAdvanceReadyAtMs = 0;
            state.questionCount += 1;

            const handler = getModeHandler();
            if (!handler) {
                state.target = null;
                setPrompt(PROMPT_IDLE);
                setFlag("", "", "");
                setFeedback("");
                notify();
                return;
            }

            handler.nextQuestion();
            notify();
        }

        function resetStats() {
            state.stats.correct = 0;
            state.stats.total = 0;
            state.stats.streak = 0;
            state.stats.bestStreak = 0;
        }

        function setLearnerBestStreak(value) {
            const best = Number(value);
            clearOverlays();
            state.active = false;
            state.phase = "idle";
            state.target = null;
            state.feedbackAdvanceReadyAtMs = 0;
            resetStats();
            state.stats.allTimeBestStreak = Number.isFinite(best) ? Math.max(0, best) : 0;
            setPrompt(state.mode === "off" ? PROMPT_IDLE : "Learner changed. Press Start to practice.");
            setFlag("", "", "");
            setFeedback("");
            notify();
        }

        function start() {
            if(!getView().canStart)return;
            clearTimer("autoNext");

            // Avoid trapping the map click dispatcher in an "active quiz" state.
            if (state.mode === "off") {
                state.active = false;
                state.phase = "idle";
                state.target = null;
                setPrompt(PROMPT_IDLE);
                setFlag("", "", "");
                setFeedback("");
                notify();
                return;
            }

            resetStats();
            state.active = true;
            state.phase = "idle";
            state.questionCount = 0;
            state.feedbackAdvanceReadyAtMs = 0;

            if (state.mode === "county-swap" && typeof state.setTxCountiesEnabled === "function") {
                state.setTxCountiesEnabled(true);
            }

            if (state.context.viewMode === "topo3d") {
                state.active = false;
                setPrompt("Quiz is disabled in Topography 3D view.");
                setFeedback("Switch to a 2D view mode to play.");
                notify();
                return;
            }

            notify();
            nextQuestion();
        }

        function stop(message) {
            clearOverlays();
            state.active = false;
            state.phase = "idle";
            state.target = null;
            state.feedbackAdvanceReadyAtMs = 0;
            setPrompt(message || PROMPT_IDLE);
            setFlag("", "", "");
            setFeedback("");
            notify();
        }

        function toggleStartStop() {
            if (state.active) stop();
            else start();
        }

        function skip() {
            if (!state.active) return;
            state.stats.total += 1;
            state.stats.streak = 0;
            if (state.target) enqueueRetry(state.target);
            setFeedbackPhase();
            setFeedback("<strong>Skipped.</strong> Added to retry queue.");
            notify();
            scheduleNextQuestion(450);
        }

        function advance() {
            if (!state.active || state.phase !== "feedback") return false;
            nextQuestion();
            return true;
        }

        function setMode(mode) {
            const resolvedMode = (mode === "off" || Object.prototype.hasOwnProperty.call(modes, mode)) ? mode : "off";
            state.mode = resolvedMode || "off";
            if (state.active) stop();
            state.target = null;
            state.phase = "idle";
            clearOverlays();
            if (state.mode === "off") {
                setPrompt(PROMPT_IDLE);
                setFlag("", "", "");
                setFeedback("");
                notify();
                return;
            }
            if (state.mode === "notebook-pins" && !state.pools.notebookPins.length) {
                setPrompt("Save a Field Notebook pin with coordinates before starting this quiz.");
                setFlag("", "", "");
                setFeedback("");
                notify();
                return;
            }
            setPrompt(PROMPT_PRESS_START);
            setFlag("", "", "");
            setFeedback("");
            notify();
        }

        function initData(options) {
            state.worldData = options.worldData;
            state.citiesData = options.citiesData;
            state.usStatesData = options.usStatesData;
            state.txCountiesData = options.txCountiesData;
            state.quizLayer = options.quizLayer || null;
            geometry.clear();
            geometry = window.TexasQuizGeometry.create(state.quizLayer?.node?.() || null);
            geometry.publish(state.projector, state.context.containerProjection, undefined, state.context.mapProjection);
            state.setCountryHighlights = options.setCountryHighlights;
            state.clearOverlays = options.clearOverlays;
            state.setTxCountiesEnabled = options.setTxCountiesEnabled;

            buildCountryPool();
            buildCityPool();
            buildUsStatePool();
            notify();
        }

        function setContext(ctx) {
            if (ctx && typeof ctx === "object") {
                if (typeof ctx.viewMode === "string") state.context.viewMode = ctx.viewMode;
                if (typeof ctx.containerName === "string") state.context.containerName = ctx.containerName;
                if (Object.prototype.hasOwnProperty.call(ctx, "containerProjection")) {
                    state.context.containerProjection = ctx.containerProjection || null;
                }
                if (Object.prototype.hasOwnProperty.call(ctx, "mapProjection")) {
                    state.context.mapProjection = ctx.mapProjection || null;
                }
                if (Object.prototype.hasOwnProperty.call(ctx, "isWarpLike")) {
                    state.context.isWarpLike = !!ctx.isWarpLike;
                }
                if (Object.prototype.hasOwnProperty.call(ctx, "zoomScale") && Number.isFinite(ctx.zoomScale) && ctx.zoomScale > 0) {
                    state.context.zoomScale = ctx.zoomScale;
                }
                if (Object.prototype.hasOwnProperty.call(ctx, "hudPromptOverride")) {
                    state.context.hudPromptOverride = typeof ctx.hudPromptOverride === "string" ? ctx.hudPromptOverride : "";
                }
                if (Object.prototype.hasOwnProperty.call(ctx, "hudHintOverride")) {
                    state.context.hudHintOverride = typeof ctx.hudHintOverride === "string" ? ctx.hudHintOverride : "";
                }
            }

            if (state.active) {
                if (state.context.viewMode === "topo3d") {
                    stop("Quiz is disabled in Topography 3D view.");
                    setFeedback("Switch to a 2D view mode to play.");
                    notify();
                    return;
                }
                if (state.mode === "county-swap" && !canRunCountySwap()) {
                    stop("County Swap requires: View Mode = Warped/Satellite/Topo2D and Container = Texas.");
                    setFeedback("Switch container/view mode, then press Start.");
                    notify();
                }
            }
        }

        function setProjector(fn, context, key) {
            state.projector = typeof fn === "function" ? fn : null;
            if (context) setContext(context);
            const changed = geometry.publish(state.projector, state.context.containerProjection, key, state.context.mapProjection);
            if (changed && state.active && state.phase === "question" && state.target?.type === "county-swap") {
                refreshCountyTarget();
                setFeedback(state.target.county ? "Map updated. Click the county containing the marker." : "This city lands outside Texas in the current map setup. Adjust the map or press Skip.");
                notify();
            }
        }

        function setTxCountiesData(data, error = '') {
            state.txCountiesData = data && data.features ? data : null;
            state.countyLoadError = String(error || '');
            notify();
        }

        function setCitiesData(data,error='') {
            state.citiesData = data && data.features ? data : null;
            state.cityLoadError=String(error||'');
            buildCityPool();
            notify();
        }

        /** @param {unknown} entries */
        function setNotebookPins(entries) {
            const source = Array.isArray(entries) ? entries : [];
            state.pools.notebookPins = source.filter((entry) => (
                entry && Number.isFinite(entry.lat) && Number.isFinite(entry.lon)
            )).map((entry) => ({
                type: "notebook-pin",
                name: TexasPlaceLabels.display(entry),
                feature: {
                    type: "Feature",
                    properties: {},
                    geometry: { type: "Point", coordinates: [entry.lon, entry.lat] }
                },
                fromRetry: false
            }));
            state.retryQueues.notebookPins = [];
            if (state.mode === "notebook-pins" && !state.active) {
                setPrompt(state.pools.notebookPins.length
                    ? PROMPT_PRESS_START
                    : "Save a Field Notebook pin with coordinates before starting this quiz.");
                notify();
            }
        }

        /** @param {unknown} entries */
        function startNotebookQuiz(entries) {
            setNotebookPins(entries);
            setMode("notebook-pins");
            if (!state.pools.notebookPins.length) return;
            start();
        }

        function isActive() {
            return state.active;
        }

        function handleMapClick(payload) {
            if (!state.active) return false;
            const safePayload = payload || {};
            if (Number.isFinite(safePayload.zoomScale) && safePayload.zoomScale > 0) {
                state.context.zoomScale = safePayload.zoomScale;
            }
            if (state.phase === "feedback") {
                if (Date.now() < state.feedbackAdvanceReadyAtMs) return true;
                nextQuestion();
                return true;
            }
            if (state.phase !== "question" || !state.target) return true;
            const handler = getModeHandler();
            if (!handler || typeof handler.handleMapClick !== "function") return true;
            handler.handleMapClick(safePayload);
            return true;
        }

        return {
            initData,
            subscribe,
            getView,
            setMode,
            toggleStartStop,
            skip,
            advance,
            setContext,
            setProjector,
            setTxCountiesData,
            setCitiesData,
            setNotebookPins,
            startNotebookQuiz,
            setLearnerBestStreak,
            isActive,
            handleMapClick
        };
    }

    function bindUI(engine) {
        const dom = {
            mode: document.getElementById("quiz-mode"),
            start: document.getElementById("quiz-start"),
            skip: document.getElementById("quiz-skip"),
            dataRetry: document.getElementById('quiz-city-retry'),
            countyRetry: document.getElementById('quiz-county-retry'),
            flag: document.getElementById("quiz-flag"),
            prompt: document.getElementById("quiz-prompt"),
            feedback: document.getElementById("quiz-feedback"),
            score: document.getElementById("quiz-score"),
            hud: document.getElementById("quiz-hud"),
            hudFlag: document.getElementById("quiz-hud-flag"),
            hudPrompt: document.getElementById("quiz-hud-prompt"),
            hudScore: document.getElementById("quiz-hud-score"),
            hudHint: document.getElementById("quiz-hud-hint")
        };

        function render(view) {
            if (dom.prompt) dom.prompt.textContent = view.promptText || "";
            if (dom.feedback) dom.feedback.innerHTML = view.feedbackHtml || "";
            if (dom.score) dom.score.textContent = view.scoreText || "";
            if (dom.mode && dom.mode.value !== view.mode) dom.mode.value = view.mode;
            if (dom.start) dom.start.textContent = view.startLabel || "Start";
            if (dom.start) dom.start.disabled = !view.canStart;
            if (dom.skip) dom.skip.disabled = !view.canSkip;
            if(dom.dataRetry)dom.dataRetry.hidden=!view.cityDataError;
            if(dom.countyRetry)dom.countyRetry.hidden=!view.countyDataError;
            renderFlagPanel(dom.flag, view.flagUrl, view.flagAlt, view.flagText);

            if (dom.hud) {
                const showHud = view.mode !== "off";
                dom.hud.classList.toggle("visible", showHud);
                dom.hud.classList.toggle("active", !!view.active);
                renderFlagPanel(dom.hudFlag, view.flagUrl, view.flagAlt, view.flagText);
                if (dom.hudPrompt) dom.hudPrompt.textContent = view.hudPromptText || "";
                if (dom.hudScore) dom.hudScore.textContent = view.scoreText || "";
                if (dom.hudHint) dom.hudHint.textContent = view.hudHintText || "";
            }
            window.dispatchEvent(new CustomEvent('txproj:quiz-state',{detail:{active:!!view.active,mode:view.mode,needsCityData:view.needsCityData,needsCountyData:view.needsCountyData}}));
        }

        if (dom.mode) {
            engine.setMode(dom.mode.value);
        }
        const unsubscribe = engine.subscribe(render);

        if (dom.mode) {
            dom.mode.addEventListener("change", (e) => engine.setMode(e.target.value));
        }
        if (dom.start) dom.start.addEventListener("click", () => engine.toggleStartStop());
        if (dom.skip) dom.skip.addEventListener("click", () => engine.skip());
        if(dom.dataRetry)dom.dataRetry.addEventListener('click',()=>window.dispatchEvent(new CustomEvent('txproj:city-data-retry')));
        if(dom.countyRetry)dom.countyRetry.addEventListener('click',()=>window.dispatchEvent(new CustomEvent('txproj:county-data-retry')));

        return { render, unsubscribe };
    }

    let engine = null;
    let ui = null;

    function init(options) {
        if (!engine) engine = createEngine();
        engine.initData(options || {});
        if (!ui) ui = bindUI(engine);
    }

    function setContext(ctx) {
        if (!engine) return;
        engine.setContext(ctx);
    }

    function setProjector(fn, context, key) {
        if (!engine) return;
        engine.setProjector(fn, context, key);
    }

    function setTxCountiesData(data, error = '') {
        if (!engine) return;
        engine.setTxCountiesData(data, error);
    }

    function setCitiesData(data,error='') {
        if (!engine) return;
        engine.setCitiesData(data,error);
    }

    function setNotebookPins(entries) {
        if (!engine) return;
        engine.setNotebookPins(entries);
    }

    function startNotebookQuiz(entries) {
        if (!engine) return;
        engine.startNotebookQuiz(entries);
    }

    function isActive() {
        return !!(engine && engine.isActive());
    }

    function handleMapClick(payload) {
        if (!engine) return false;
        return engine.handleMapClick(payload || {});
    }

    function getView() {
        if (!engine) return null;
        return engine.getView();
    }

    function setLearnerBestStreak(value) {
        if (!engine) return;
        engine.setLearnerBestStreak(value);
    }

    return {
        init,
        setContext,
        setProjector,
        setTxCountiesData,
        setCitiesData,
        setNotebookPins,
        startNotebookQuiz,
        setLearnerBestStreak,
        isActive,
        handleMapClick,
        getView
    };
})();
