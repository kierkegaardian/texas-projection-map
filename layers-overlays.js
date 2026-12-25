// layers-overlays.js

/* global d3, TexasLayersCore, TexasWeather */

window.TexasLayersOverlays = (function() {
    const core = TexasLayersCore;
    const cityFormat = d3.format(",.0f");
    let cityHoverToken = 0;
    const scriptLoadPromises = new Map();
    let projectedPointCache = new WeakMap();
    const loadingLabels = {
        riversData: "Loading rivers",
        lakesData: "Loading lakes",
        roadsData: "Loading roads",
        citiesData: "Loading cities",
        citiesData50m: "Loading detailed cities",
        citiesData10m: "Loading ultra-detailed cities",
        peaksData: "Loading peaks",
        customCities: "Loading custom cities"
    };
    let lastOverlayWarpPath = null;
    let lastOverlayRenderKey = "";
    let renderVersion=0;
    let cityRenderVersion=0;
    let renderPending=false,cityPending=false;
    const getRenderState=()=>({pending:renderPending||cityPending});
    function reportRenderState(){repaintCityObstacles();window.dispatchEvent(new CustomEvent("txproj:overlay-state",{detail:getRenderState()}));}
    let geometryProvider=null;
    let lineRenderer=null;
    let quizActive=false;
    let labelMeasureContext=null;
    let labelObstacleObserver=null;
    let labelObstacles=[];
    let paintedLabelObstacles=[];
    let publishedCityPoints=null;
    let selectedCityKey=null;
    let focusedCityKey=null;
    /** @param {object} feature */
    function cityIdentity(feature) {
        const coords=feature.geometry?.coordinates || [];
        return `${feature.properties?.name || 'city'}|${coords[0]}|${coords[1]}`;
    }
    /** @param {object|null} feature */
    function selectCity(feature) {
        selectedCityKey=feature?cityIdentity(feature):null;
        core.getState().overlayGroups.cities?.selectAll('circle.city')
            .classed('inspect-locked',d=>cityIdentity(d.feature)===selectedCityKey);
    }
    window.addEventListener('txproj:quiz-state',event=>{
        const active=!!event.detail.active;if(active===quizActive)return;quizActive=active;
        core.getState().overlayGroups.cities?.selectAll('text.city-label').style('display',active?'none':null);
        reportRenderState();
    });
    function setGeometryProvider(provider){
        geometryProvider=provider;
        if(!lineRenderer&&new URLSearchParams(location.search).get('lineRenderer')==='gpu'){
            lineRenderer=TexasLineLayerRenderer.create({onFailure:message=>{
                TexasViewModes.setLoading('line-renderer-error',true,message);
                queueMicrotask(()=>{
                    invalidateGeometry();
                    renderFeatures(core.getState().lastWarpPath).catch(error=>TexasViewModes.setLoading('overlay-error',true,String(error)))
                        .finally(()=>TexasViewModes.setLoading('line-renderer-error',false));
                });
            }});
            window.__txGpuLines=lineRenderer;
        }
        invalidateGeometry();
    }
    function setLineView(viewport){lineRenderer?.setView(viewport);}
    async function prepareGeometry(path,features){
        if(!geometryProvider)throw new Error("Layer geometry provider is not configured.");
        return geometryProvider.prepare(path,features);
    }
    /** @type {WeakMap<object,Map<string,Promise<void>>>} */
    const featureLoads=new WeakMap();
    const preparedLineCollections = new WeakMap();

    function getZoomLevel(scale) {
        if (!Number.isFinite(scale) || scale <= 0) return 0;
        return Math.max(0, Math.log2(scale) * 2 + 2);
    }

    function getCityRankThreshold(scale) {
        if (scale < 1.4) return 2;
        if (scale < 2.2) return 3;
        if (scale < 3.6) return 4;
        if (scale < 5.5) return 5;
        if (scale < 8) return 6;
        if (scale < 12) return 8;
        if (scale < 18) return 10;
        if (scale < 26) return 12;
        return 14;
    }

    function cityVisible(feature, scale) {
        const props = feature.properties || {};
        const scalerank = Number.isFinite(props.scalerank) ? props.scalerank : 10;
        const minZoom = Number.isFinite(props.min_zoom) ? props.min_zoom : null;
        const rankThreshold = getCityRankThreshold(scale);
        if (scalerank > rankThreshold) return false;
        if (minZoom !== null) {
            const zoomLevel = getZoomLevel(scale);
            if (zoomLevel < minZoom) return false;
        }
        return true;
    }

    function cityRadius(feature, scale) {
        const props = feature.properties || {};
        const scalerank = Number.isFinite(props.scalerank) ? props.scalerank : 10;
        let base = 1.6;
        if (scalerank <= 2) base = 2.6;
        else if (scalerank <= 4) base = 2.2;
        return base / Math.max(scale, 0.5);
    }

    function getCityCountry(props) {
        return props.adm0name || props.sov0name || props.adm0_a3 || "Unknown";
    }

    function isLowPowerMode() {
        return !!(document.body && document.body.classList.contains("low-power-mode"));
    }

    function setLoadingState(key, loading, label) {
        if (!window.TexasViewModes || typeof TexasViewModes.setLoading !== "function") return;
        TexasViewModes.setLoading(key, !!loading, label || loadingLabels[key] || "Loading data");
    }

    function loadScriptOnce(path) {
        if (scriptLoadPromises.has(path)) return scriptLoadPromises.get(path);
        const promise = new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = path;
            script.async = true;
            script.defer = true;
            script.onload = () => resolve();
            script.onerror = () => reject(new Error(`Failed to load script: ${path}`));
            document.head.appendChild(script);
        });
        scriptLoadPromises.set(path, promise);
        return promise;
    }

    function getProjectedPoint(feature, warpPath) {
        if (!feature || !warpPath) return null;
        let byPath = projectedPointCache.get(feature);
        if (!byPath) {
            byPath = new WeakMap();
            projectedPointCache.set(feature, byPath);
        }
        if (byPath.has(warpPath)) return byPath.get(warpPath);
        const point = geometryProvider.centroid(feature);
        const safePoint = point && Number.isFinite(point[0]) && Number.isFinite(point[1]) ? point : null;
        byPath.set(warpPath, safePoint);
        return safePoint;
    }

    function formatCityHtml(feature) {
        const props = feature.properties || {};
        const safe = value => String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
        const name = safe(props.name || "City");
        const country = safe(getCityCountry(props));
        const pop = Number.isFinite(props.pop_max) ? cityFormat(props.pop_max) : "No data";
        const rank = Number.isFinite(props.scalerank) ? props.scalerank : "n/a";
        const type = safe(props.featurecla || "Place");
        return `<div class="hover-card"><div class="hover-title">${name}</div><div class="hover-grid"><div class="hover-row"><span class="hover-label">Country</span><span class="hover-value">${country}</span></div><div class="hover-row"><span class="hover-label">Population</span><span class="hover-value">${pop}</span></div><div class="hover-row"><span class="hover-label">Class</span><span class="hover-value">${type}</span></div><div class="hover-row"><span class="hover-label">Rank</span><span class="hover-value">${rank}</span></div></div></div>`;
    }

    function applyWeather(state, baseHtml, lon, lat) {
        if (!window.TexasWeather || !TexasWeather.isEnabled()) {
            state.hoverInfo.html(baseHtml);
            return;
        }
        const token = ++cityHoverToken;
        state.hoverInfo.html(`${baseHtml}${TexasWeather.getLoadingHtml()}`);
        TexasWeather.getWeatherHtml(lat, lon).then((weatherHtml) => {
            if (token !== cityHoverToken) return;
            state.hoverInfo.html(`${baseHtml}${weatherHtml}`);
        });
    }

    const cityHover = TexasBoundaryHover.create({
        contains: event => window.TexasProjectionUI?.isInspectLocked?.() !== true && core.getState().containsPointer?.(event) !== false,
        enter: (event, feature) => showCityTooltip(core.getState(), event, feature),
        move: event => moveTooltip(core.getState(), event),
        leave: () => hideCityTooltip(core.getState())
    });

    function showCityTooltip(state, event, feature) {
        if (window.TexasProjectionUI && typeof window.TexasProjectionUI.revealStats === "function") {
            window.TexasProjectionUI.revealStats();
        }
        if (!state.tooltip) return;
        const name = feature.properties && feature.properties.name ? feature.properties.name : "City";
        state.tooltip.style("display", "block").text(name);
        if (state.hoverInfo) {
            const baseHtml = formatCityHtml(feature);
            const coords = feature.geometry && feature.geometry.coordinates ? feature.geometry.coordinates : null;
            if (coords) applyWeather(state, baseHtml, coords[0], coords[1]);
            else state.hoverInfo.html(baseHtml);
        }
    }

    function moveTooltip(state, event) {
        if (!state.tooltip) return;
        state.tooltip.style("left", `${event.pageX + 10}px`).style("top", `${event.pageY - 10}px`);
    }

    function hideCityTooltip(state) {
        cityHoverToken += 1;
        if (!state.tooltip) return;
        state.tooltip.style("display", "none");
        if (window.TexasProjectionUI?.isInspectLocked?.()) return;
        if (state.hoverInfo) {
            const fallback = core.getLastCountryHtml();
            state.hoverInfo.html(fallback || "Tap or hover to explore.");
        }
    }

    function parseFeatureCollection(value) {
        if (!value) return null;
        if (typeof value === "string") {
            try {
                return JSON.parse(value);
            } catch {
                return null;
            }
        }
        if (typeof value === "object" && value && value.type === "FeatureCollection" && Array.isArray(value.features)) return value;
        return null;
    }

    function getGlobalFeatureCollection(name) {
        if (typeof window === "undefined") return null;
        if (typeof window[name] === "undefined") return null;
        return parseFeatureCollection(window[name]);
    }

    function roadClass(feature) {
        const type = (feature && feature.properties && feature.properties.type) ? String(feature.properties.type).toLowerCase() : "";
        const isExpressway = feature && feature.properties && Number(feature.properties.expressway) === 1;
        if (isExpressway || type.includes("major")) return "road major";
        if (type.includes("secondary")) return "road secondary";
        return "road";
    }

    function featureCapFor(type, scale) {
        const lowPower = isLowPowerMode();
        if (type === "roads") {
            if (scale < 1.4) return lowPower ? 160 : 420;
            if (scale < 2.4) return lowPower ? 260 : 700;
            if (scale < 5) return lowPower ? 420 : 1100;
            return lowPower ? 720 : 1800;
        }
        if (type === "rivers") {
            if (scale < 1.4) return lowPower ? 110 : 280;
            if (scale < 2.4) return lowPower ? 170 : 420;
            return lowPower ? 260 : 620;
        }
        if (type === "lakes") {
            if (scale < 1.4) return lowPower ? 90 : 260;
            if (scale < 2.4) return lowPower ? 140 : 360;
            return lowPower ? 220 : 540;
        }
        return Number.MAX_SAFE_INTEGER;
    }

    function isPriorityFeature(type, feature) {
        const props = feature && feature.properties ? feature.properties : {};
        if (type === "roads") return Number(props.expressway) === 1;
        if (Number.isFinite(props.scalerank)) return props.scalerank <= 2;
        return false;
    }

    function limitFeaturesForPerf(features, type, scale) {
        if (!Array.isArray(features) || !features.length) return [];
        const cap = featureCapFor(type, scale);
        if (!Number.isFinite(cap) || features.length <= cap) return features;
        const mustKeep = [];
        const optional = [];
        for (const feature of features) {
            if (isPriorityFeature(type, feature)) mustKeep.push(feature);
            else optional.push(feature);
        }
        if (mustKeep.length >= cap) return mustKeep.slice(0, cap);
        const needed = cap - mustKeep.length;
        if (!optional.length || needed <= 0) return mustKeep;
        const stride = Math.max(1, Math.floor(optional.length / needed));
        for (let i = 0; i < optional.length && mustKeep.length < cap; i += stride) {
            mustKeep.push(optional[i]);
        }
        return mustKeep;
    }

    async function getRenderableLines(collection, type, path, owns, state) {
        if (!state.viewport) return null;
        const features = collection?.features || [];
        const revision = geometryProvider.getState().revision;
        const prepared = preparedLineCollections.get(collection);
        if (!prepared || prepared.path !== path || prepared.revision !== revision) {
            // A city request may be active too; bounded batches share the registry.
            const batchSize = 2048;
            for (let offset = 0; offset < features.length; offset += batchSize) {
                if (!owns() || !await geometryProvider.prepareBounds(path, features.slice(offset, offset + batchSize)) || !owns()) return null;
            }
            preparedLineCollections.set(collection, { path, revision });
        }
        const selected=TexasLineDetail.select(features, {type, viewport:state.viewport,
            cap:featureCapFor(type, state.zoomScale || 1), bounds:geometryProvider.bounds});
        if(!owns())return null;
        return selected;
    }

    async function publishLines(group,features,className,path,owns){
        if(lineRenderer&&await lineRenderer.paint(group.node(),features,typeof className==='function'?className:()=>className,geometryProvider,path,owns))return owns();
        if(!owns()||!await prepareGeometry(path,features)||!owns())return false;
        paintLines(group,features,className);return true;
    }

    function paintLines(group, features, className) {
        group.selectAll('path').data(features, TexasLineDetail.key).join(
            enter => enter.append('path').attr('class', className),
            update => update,
            exit => exit.remove()
        ).each(function(feature) {
            const path = geometryProvider.path(feature);
            if (this.getAttribute('d') !== path) d3.select(this).attr('d', path);
        });
        group.style('display', null);
    }

    function invalidateGeometry() {
        cityHover.clear();
        ++renderVersion; ++cityRenderVersion;
        renderPending=cityPending=false;reportRenderState();
        for(const group of Object.values(core.getState().overlayGroups))group.style("display","none");
        projectedPointCache = new WeakMap();
        publishedCityPoints=null;
        lastOverlayWarpPath = null;
        lastOverlayRenderKey = "";
    }

    function getZoomBucket(scale) {
        if (!Number.isFinite(scale) || scale <= 0) return "z0";
        if (scale < 1.4) return "z1";
        if (scale < 2.4) return "z2";
        if (scale < 4) return "z3";
        if (scale < 8) return "z4";
        return "z5";
    }

    function getOverlayRenderKey(state) {
        const toggles = state.featureToggles || {};
        return [
            getZoomBucket(state.zoomScale || 1),
            isLowPowerMode() ? "low" : "full",
            toggles.rivers ? "r1" : "r0",
            toggles.lakes ? "l1" : "l0",
            toggles.roads ? "rd1" : "rd0",
            toggles.cities ? "c1" : "c0",
            toggles.peaks ? "p1" : "p0",
            (toggles.roads || toggles.rivers) && state.viewport ? [state.viewport.x,state.viewport.y,state.viewport.k,state.viewport.width,state.viewport.height].join(",") : ""
        ].join("|");
    }

    function ensureFeatureCollection(state, stateKey, globalNames, fallbackPath) {
        let loads=featureLoads.get(state);
        if(!loads){loads=new Map();featureLoads.set(state,loads);}
        if(loads.has(stateKey))return loads.get(stateKey);
        const owner=loads;
        const job=loadFeatureCollection(state,stateKey,globalNames,fallbackPath).finally(()=>owner.delete(stateKey));
        owner.set(stateKey,job);
        return job;
    }

    async function loadFeatureCollection(state, stateKey, globalNames, fallbackPath) {
        if (state[stateKey]) return;
        for (const name of globalNames) {
            const data = getGlobalFeatureCollection(name);
            if (data) {
                state[stateKey] = data;
                return;
            }
        }
        if (fallbackPath) {
            setLoadingState(stateKey, true);
            try {
                if (/\.js($|\?)/i.test(fallbackPath)) {
                    await loadScriptOnce(fallbackPath);
                    for (const name of globalNames) {
                        const data = getGlobalFeatureCollection(name);
                        if (data) {
                            state[stateKey] = data;
                            return;
                        }
                    }
                    throw new Error(`No feature collection globals found after loading ${fallbackPath}`);
                }
                const response = await fetch(fallbackPath);
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                state[stateKey] = await response.json();
            } catch (err) {
                console.warn(`TexasLayersOverlays: unable to load ${fallbackPath} for ${stateKey}`, err);
                state[stateKey] = { type: "FeatureCollection", features: [] };
            } finally {
                setLoadingState(stateKey, false);
            }
            return;
        }
        state[stateKey] = { type: "FeatureCollection", features: [] };
    }

    function cityCandidates(state) {
        const scale = state.zoomScale || 1;
        const use10m = scale >= 8 && state.citiesData10m;
        const useDetailed = !use10m && scale >= 4 && state.citiesData50m;
        const source = use10m ? state.citiesData10m : (useDetailed ? state.citiesData50m : state.citiesData);
        const sourceFeatures = source && Array.isArray(source.features) ? source.features : [];
        return sourceFeatures.filter(d=>cityVisible(d,scale));
    }

    function renderCities(state,warpPath){
        const visible = cityCandidates(state)
            .map((feature) => {
                const point = getProjectedPoint(feature, warpPath);
                if (!point) return null;
                return { feature, x: point[0], y: point[1] };
            })
            .filter(Boolean);
        publishedCityPoints={path:warpPath,revision:geometryProvider.getState().revision,points:visible};
        paintCities(state,visible);
    }

    /** Reconcile deferred obstacle changes using only current published points. @returns {boolean} */
    function repaintCityObstacles(){
        if(!publishedCityPoints||getRenderState().pending)return false;
        const current=core.getState();
        // Gesture-end viewport publication supplies the latest camera.
        if(!current.mapContainer||current.mapContainer.classList.contains('is-zooming')||!current.featureToggles.cities||
            !current.lastWarpPath||current.overlayGroups.cities.style('display')==='none')return false;
        if(publishedCityPoints.path!==current.lastWarpPath||publishedCityPoints.revision!==geometryProvider.getState().revision)return false;
        if(TexasCityLayout.sameObstacles(paintedLabelObstacles,labelObstacles))return false;
        paintCities(current,publishedCityPoints.points);
        return true;
    }

    function paintCities(state,visible){
        const citiesLayer=state.overlayGroups.cities;
        citiesLayer.style('display',null);
        const scale=state.zoomScale||1;
        const view=state.viewport||{x:0,y:0,k:scale,width:state.mapContainer?.clientWidth||1000,height:state.mapContainer?.clientHeight||800};
        if(!labelMeasureContext){
            labelMeasureContext=document.createElement('canvas').getContext('2d');
            if(!labelMeasureContext)throw new Error('City label measurement is unavailable.');
            labelMeasureContext.font='12px sans-serif';
        }
        if(state.mapContainer&&!labelObstacleObserver){
            labelObstacles=TexasCityLayout.obstacles(state.mapContainer);
            labelObstacleObserver=new ResizeObserver(()=>{
                const current=core.getState();
                labelObstacles=TexasCityLayout.obstacles(current.mapContainer);
                if(repaintCityObstacles())reportRenderState();
            });
            labelObstacleObserver.observe(state.mapContainer);
            state.mapContainer.querySelectorAll('#stats,#view-notice,#zoom-controls,#toggle-sidebar-btn').forEach(node=>labelObstacleObserver.observe(node));
        }
        const layout=TexasCityLayout.layout(visible,view,text=>labelMeasureContext.measureText(text).width,labelObstacles);
        const cityKey = d => cityIdentity(d.feature);
        const bindCityPointer = selection => selection
            .on("mouseover", (event, d) => cityHover.move(event, d.feature, event.currentTarget))
            .on("mousemove", (event, d) => cityHover.move(event, d.feature, event.currentTarget))
            .on("mouseout", event => cityHover.leave(event.currentTarget))
            .on("click",(event,d)=>{
                if (quizActive || window.TexasGeodesic?.isEnabled?.()) return;
                event.stopPropagation();
                window.dispatchEvent(new CustomEvent('txproj:city-selected',{detail:{feature:d.feature}}));
            });
        bindCityPointer(citiesLayer.selectAll('circle.city-hit').data(layout.markers,cityKey).join('circle')
            .attr('class','city-hit').attr('r',12/scale)
            .attr('cx',d=>d.x).attr('cy',d=>d.y).attr('aria-hidden','true'));
        const cityMarkers=citiesLayer.selectAll("circle.city").data(layout.markers, cityKey).join("circle")
            .attr("class", "city")
            .classed('inspect-locked',d=>cityKey(d)===selectedCityKey)
            .attr("r", d => cityRadius(d.feature, scale))
            .attr("cx", d => d.x)
            .attr("cy", d => d.y);
        const keyboardCities=cityMarkers.nodes();
        if (!keyboardCities.some(node=>cityKey(d3.select(node).datum())===focusedCityKey)) {
            focusedCityKey=keyboardCities.length?cityKey(d3.select(keyboardCities[0]).datum()):null;
        }
        bindCityPointer(cityMarkers)
            .attr('role','button')
            .attr('aria-label',d=>`Inspect ${d.feature.properties?.name || 'city'} on map`)
            .attr('tabindex',d=>cityKey(d)===focusedCityKey?'0':'-1')
            .on('focus',(_,d)=>{
                focusedCityKey=cityKey(d);
                cityMarkers.attr('tabindex',item=>cityKey(item)===focusedCityKey?'0':'-1');
            })
            .on('keydown',(event,d)=>{
                if(event.key==='Enter'||event.key===' '){
                    event.preventDefault();
                    window.dispatchEvent(new CustomEvent('txproj:city-selected',{detail:{feature:d.feature}}));
                    return;
                }
                let index=keyboardCities.indexOf(event.currentTarget);
                if(event.key==='ArrowRight'||event.key==='ArrowDown')index=(index+1)%keyboardCities.length;
                else if(event.key==='ArrowLeft'||event.key==='ArrowUp')index=(index-1+keyboardCities.length)%keyboardCities.length;
                else if(event.key==='Home')index=0;
                else if(event.key==='End')index=keyboardCities.length-1;
                else return;
                event.preventDefault();
                keyboardCities[index]?.focus();
            });
        citiesLayer.selectAll('text.city-label').data(layout.labels,cityKey).join('text')
            .attr('class','city-label').attr('x',d=>d.labelX).attr('y',d=>d.labelY)
            .attr('font-size',12/scale).attr('stroke-width',2.5/scale).text(d=>d.text)
            .style('display',quizActive?'none':null);
        paintedLabelObstacles=labelObstacles;
    }

    async function ensureCustomCities(state) {
        if (state.customCities) return;
        await ensureFeatureCollection(state, "customCities", ["customCitiesData"], "data/custom_cities.json");
    }

    function mergeCustomCities(target, custom) {
        if (!target || !custom || target.__customMerged) return;
        const targetFeatures = target.features || [];
        const customFeatures = custom.features || [];
        const seen = new Set(targetFeatures.map((f) => {
            const coords = f.geometry && f.geometry.coordinates ? f.geometry.coordinates : [];
            return `${(f.properties && f.properties.name) || ""}|${coords[0]}|${coords[1]}`;
        }));
        customFeatures.forEach((f) => {
            const coords = f.geometry && f.geometry.coordinates ? f.geometry.coordinates : [];
            const key = `${(f.properties && f.properties.name) || ""}|${coords[0]}|${coords[1]}`;
            if (seen.has(key)) return;
            targetFeatures.push(f);
            seen.add(key);
        });
        target.__customMerged = true;
    }

    async function setFeatureToggles(toggles, options = {}) {
        ++renderVersion; ++cityRenderVersion;
        renderPending=cityPending=false;reportRenderState();
        const state = core.getState();
        Object.entries(toggles || {}).forEach(([feature, enabled]) => {
            if(state.featureToggles[feature]!==!!enabled)lastOverlayRenderKey="";
            state.featureToggles[feature] = !!enabled;
            if(!enabled)state.overlayGroups[feature]?.style("display","none");
        });
        if (options.render !== false) await renderFeatures(state.lastWarpPath);
    }

    async function setFeatureToggle(feature, enabled) {
        await setFeatureToggles({ [feature]: enabled });
    }

    async function setZoomScale(scale) {
        const state = core.getState();
        core.setZoomScale(scale);
        const request=++cityRenderVersion,path=state.lastWarpPath,geometryRevision=geometryProvider?.getState().revision;
        const owns=()=>request===cityRenderVersion&&state.lastWarpPath===path&&state.featureToggles.cities&&geometryRevision===geometryProvider?.getState().revision;
        if (state.featureToggles.cities && state.citiesData && state.lastWarpPath) {
            cityPending=true;reportRenderState();
            try {
            if (state.zoomScale >= 4 && !state.citiesData50m) {
                await ensureFeatureCollection(state, "citiesData50m", ["citiesData50m", "citiesData50mText"], "data/ne_50m_populated_places_simple.json");
            }
            if (state.zoomScale >= 8 && !state.citiesData10m) {
                await ensureFeatureCollection(state, "citiesData10m", ["citiesData10m"], "data/ne_10m_populated_places_simple.json");
            }
            if(!owns())return;
            if (state.customCities) {
                mergeCustomCities(state.citiesData, state.customCities);
                if (state.citiesData50m) mergeCustomCities(state.citiesData50m, state.customCities);
                if (state.citiesData10m) mergeCustomCities(state.citiesData10m, state.customCities);
            }
            if(!await prepareGeometry(path,cityCandidates(state))||!owns())return;
            renderCities(state, state.lastWarpPath);
            } finally {
                if(request===cityRenderVersion){cityPending=false;reportRenderState();}
            }
        }
    }

    /** @param {{x:number,y:number,k:number,width:number,height:number}} viewport */
    async function refreshViewport(viewport) {
        core.setViewport(viewport);
        core.setZoomScale(viewport.k);
        await renderFeatures(core.getState().lastWarpPath, { appearance: false, refreshCities: true });
    }

    /** @param {Function|null} warpPath @param {{appearance?:boolean,refreshCities?:boolean}} [options] */
    async function renderFeatures(warpPath, options = {}) {
        const state = core.getState();
        const request=++renderVersion,cityRequest=++cityRenderVersion,geometryRevision=geometryProvider?.getState().revision;
        const wasCityPending=cityPending;renderPending=true;cityPending=false;reportRenderState();
        const renderKey=getOverlayRenderKey(state);
        const owns=()=>request===renderVersion&&state.lastWarpPath===warpPath&&getOverlayRenderKey(state)===renderKey&&geometryRevision===geometryProvider?.getState().revision;
        state.lastWarpPath = warpPath;
        try {
        if (!warpPath)return;
        if (options.appearance !== false) {
            await core.ensureCountryStats();
            if(!owns())return;
            core.applyCountryFill();
            core.notifyLegend();
        }

        if (!wasCityPending && lastOverlayWarpPath === warpPath && lastOverlayRenderKey === renderKey) {
            if (options.refreshCities) await setZoomScale(state.zoomScale);
            return;
        }

        const riversLayer = state.overlayGroups.rivers;
        const lakesLayer = state.overlayGroups.lakes;
        const roadsLayer = state.overlayGroups.roads;
        const peaksLayer = state.overlayGroups.peaks;

        if (state.featureToggles.rivers) {
            await ensureFeatureCollection(state, "riversData", ["riversData"], "data/ne_110m_rivers_lake_centerlines.json");
            if(!owns())return;
            const rivers = await getRenderableLines(state.riversData, "rivers", warpPath, owns, state);
            if(!rivers||!owns())return;
            if(!await publishLines(riversLayer,rivers,"river",warpPath,owns))return;
        } else {
            lineRenderer?.clear(riversLayer.node());
            riversLayer.selectAll("path").remove();
        }

        if (state.featureToggles.roads) {
            await ensureFeatureCollection(state, "roadsData", ["roadsData"], "roads-data.js");
            if(!owns())return;
            const roads = await getRenderableLines(state.roadsData, "roads", warpPath, owns, state);
            if(!roads||!owns())return;
            if(!await publishLines(roadsLayer,roads,roadClass,warpPath,owns))return;
        } else {
            lineRenderer?.clear(roadsLayer.node());
            roadsLayer.selectAll("path").remove();
        }

        if (state.featureToggles.lakes) {
            await ensureFeatureCollection(state, "lakesData", ["lakesData"], "data/ne_110m_lakes.json");
            if(!owns())return;
            const lakes = limitFeaturesForPerf(state.lakesData.features, "lakes", state.zoomScale || 1);
            if(!await prepareGeometry(warpPath,lakes)||!owns())return;
            lakesLayer.selectAll("path").data(lakes).join("path").attr("class", "lake").attr("d", geometryProvider.path);
            lakesLayer.style("display",null);
        } else {
            lakesLayer.selectAll("path").remove();
        }

        if (state.featureToggles.cities) {
            await ensureFeatureCollection(state, "citiesData", ["citiesData"], "data/ne_110m_populated_places_simple.json");
            if(!owns())return;
            await ensureCustomCities(state);
            if(!owns())return;
            mergeCustomCities(state.citiesData, state.customCities);
            if (state.zoomScale >= 4 && !state.citiesData50m) {
                await ensureFeatureCollection(state, "citiesData50m", ["citiesData50m", "citiesData50mText"], "data/ne_50m_populated_places_simple.json");
                if(!owns())return;
            }
            if (state.zoomScale >= 8 && !state.citiesData10m) {
                await ensureFeatureCollection(state, "citiesData10m", ["citiesData10m"], "data/ne_10m_populated_places_simple.json");
                if(!owns())return;
            }
            mergeCustomCities(state.citiesData50m, state.customCities);
            mergeCustomCities(state.citiesData10m, state.customCities);
            if(!await prepareGeometry(warpPath,cityCandidates(state))||!owns())return;
            if(cityRequest===cityRenderVersion)renderCities(state, warpPath);
        } else if (!state.featureToggles.cities) {
            state.overlayGroups.cities.selectAll("circle").remove();
            state.overlayGroups.cities.selectAll('text.city-label').remove();
        }

        if (state.featureToggles.peaks) {
            await ensureFeatureCollection(state, "peaksData", ["peaksData"], "data/ne_110m_geography_regions_elevation_points.json");
            if(!owns())return;
            if(!await prepareGeometry(warpPath,state.peaksData.features)||!owns())return;
            peaksLayer.selectAll("circle").data(state.peaksData.features).join("circle")
                .attr("class", "peak")
                .attr("r", 2.5)
                .attr("cx", d => (getProjectedPoint(d, warpPath) || [NaN, NaN])[0])
                .attr("cy", d => (getProjectedPoint(d, warpPath) || [NaN, NaN])[1])
                .selectAll("title").data(d=>[d]).join("title").text(d => d.properties.name || "Peak");
            peaksLayer.style("display",null);
        } else {
            peaksLayer.selectAll("circle").remove();
        }
        if(owns()){
            lastOverlayWarpPath=warpPath;
            lastOverlayRenderKey=renderKey;
        }
        } finally {
            if(request===renderVersion){renderPending=false;reportRenderState();}
        }
    }

    return {
        clearHover: cityHover.clear,
        getCityHoverHtml: formatCityHtml,
        selectCity,
        getRenderState,
        setGeometryProvider,
        setLineView,
        setFeatureToggle,
        setFeatureToggles,
        invalidateGeometry,
        setZoomScale,
        refreshViewport,
        renderFeatures
    };
})();
