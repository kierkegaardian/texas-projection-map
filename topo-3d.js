// topo-3d.js
/* global */
window.TexasTopo3D = (function() {
    const state = {
        container: null, loadingEl: null, renderer: null, scene: null, camera: null, group: null, mesh: null, canvas: null,
        ready: false, running: false, pendingInit: null, heightmapSrc: null, colorSrc: null,
        exaggeration: 1, baseDisplacement: 0.35, baseBias: -0.18,
        drag: { active: false, x: 0, y: 0, rotX: -0.55, rotY: 0 }, zoom: 2.5, pointers: new Map(), pinchDistance: null,
        handlers: null, loadToken: 0, resizeObserver: null, threeReadyHandler: null, threeScriptPromise: null, animationFrame: 0
    };
    function ensureThreeScript() {
        if (window.THREE) return Promise.resolve();
        if (state.threeScriptPromise) return state.threeScriptPromise;
        state.threeScriptPromise = new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = "vendor/three.min.js";
            script.async = true;
            script.defer = true;
            script.onload = () => {
                window.dispatchEvent(new Event("three-ready"));
                resolve();
            };
            script.onerror = () => reject(new Error("Failed to load Three.js"));
            document.head.appendChild(script);
        });
        return state.threeScriptPromise;
    }
    function ensureLoading() {
        if (!state.container) return;
        if (!state.loadingEl) {
            const el = document.createElement("div");
            el.className = "topo3d-loading";
            el.textContent = "Loading 3D terrain…";
            state.container.appendChild(el);
            state.loadingEl = el;
        }
        state.loadingEl.style.display = "block";
    }
    function hideLoading() {
        if (state.loadingEl) state.loadingEl.style.display = "none";
    }
    function setError(message) {
        ensureLoading();
        if (state.loadingEl) state.loadingEl.textContent = message;
        if (state.mesh && state.mesh.material) { state.mesh.material.wireframe = true; state.mesh.material.color.setHex(0x444444); state.mesh.material.needsUpdate = true; }
    }
    function resize() {
        if (!state.container || !state.renderer || !state.camera) return;
        const rect = state.container.getBoundingClientRect();
        const width = Math.max(1, rect.width);
        const height = Math.max(1, rect.height);
        state.renderer.setSize(width, height);
        state.camera.aspect = width / height;
        state.camera.updateProjectionMatrix();
        updateCamera();
    }
    function renderFrame() {
        state.animationFrame = 0;
        if (!state.running || !state.renderer || !state.scene || !state.camera) return;
        state.renderer.render(state.scene, state.camera);
    }
    function requestRender() {
        if (!state.running || state.animationFrame) return;
        state.animationFrame = requestAnimationFrame(renderFrame);
    }
    /** Fit a sphere enclosing every displaced vertex at any drag rotation.
     * @param {number} aspect @param {number} fieldOfView @param {number} relief
     * @returns {number}
     */
    function fittedDistance(aspect, fieldOfView, relief) {
        const extent = Math.max(Math.abs(state.baseBias * relief), Math.abs((state.baseBias + state.baseDisplacement) * relief));
        const radius = Math.hypot(1, 0.5, extent);
        const halfAngle = Math.atan(Math.tan(fieldOfView * Math.PI / 360) * Math.min(1, aspect));
        return 1.08 * radius / Math.sin(halfAngle);
    }
    /** Preserve the original close-up distance while allowing a fitted overview.
     * @param {number} value @returns {number}
     */
    function clampZoom(value) {
        const fit = fittedDistance(state.camera.aspect, state.camera.fov, state.exaggeration);
        const closest = 2.5 * Math.hypot(0.6, 1.6) / fit;
        const farthest = Math.max(5.2, 2.5 * Math.hypot(0.6, 5.2) / fit);
        return Math.max(closest, Math.min(farthest, value));
    }
    /** @returns {{scale:number,min:number,max:number}|null} */
    function getZoomState() {
        if (!state.camera) return null;
        return {scale:2.5/state.zoom, min:2.5/clampZoom(Infinity), max:2.5/clampZoom(0)};
    }
    /** @param {number} factor */
    function zoomByFactor(factor) {
        if (!state.camera || !Number.isFinite(factor) || factor <= 0) return;
        state.zoom = clampZoom(state.zoom / factor);
        updateCamera();
    }
    function updateCamera() {
        if (!state.camera) return;
        state.zoom = clampZoom(state.zoom);
        // Keep zoom relative to a viewport-sized overview, including after rotation.
        const distance = fittedDistance(state.camera.aspect, state.camera.fov, state.exaggeration) * state.zoom / 2.5;
        const directionLength = Math.hypot(0.6, 2.5);
        state.camera.position.set(0, distance * 0.6 / directionLength, distance * 2.5 / directionLength);
        state.camera.lookAt(0, 0, 0);
        window.dispatchEvent(new CustomEvent("txproj:terrain-zoom", {detail:getZoomState()}));
        requestRender();
    }
    function updateRotation() {
        if (!state.group) return;
        state.group.rotation.x = state.drag.rotX;
        state.group.rotation.y = state.drag.rotY;
        requestRender();
    }
    function updateDisplacement() {
        if (!state.mesh || !state.mesh.material) return;
        const scale = state.baseDisplacement * state.exaggeration;
        state.mesh.material.displacementScale = scale;
        state.mesh.material.displacementBias = state.baseBias * state.exaggeration;
        state.mesh.material.needsUpdate = true;
        updateCamera();
    }
    function attachControls() {
        if (!state.renderer) return;
        const canvas = state.renderer.domElement;
        state.canvas = canvas;
        const getPinchDistance = () => {
            const pts = Array.from(state.pointers.values());
            if (pts.length < 2) return null;
            const dx = pts[0].x - pts[1].x;
            const dy = pts[0].y - pts[1].y;
            return Math.hypot(dx, dy);
        };
        state.handlers = {
            pointerdown: (event) => {
                state.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
                state.drag.active = state.pointers.size === 1;
                if (state.drag.active) {
                    state.drag.x = event.clientX;
                    state.drag.y = event.clientY;
                }
                if (state.pointers.size === 2) state.pinchDistance = getPinchDistance();
                canvas.setPointerCapture(event.pointerId);
            },
            pointermove: (event) => {
                if (!state.pointers.has(event.pointerId)) return;
                state.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
                if (state.pointers.size >= 2) {
                    const dist = getPinchDistance();
                    if (dist && state.pinchDistance && state.pinchDistance > 1e-3) {
                        const factor = dist / state.pinchDistance;
                        if (Number.isFinite(factor) && factor > 0) {
                            state.zoom = clampZoom(state.zoom / factor);
                            updateCamera();
                        }
                        state.pinchDistance = dist;
                    }
                    state.drag.active = false;
                    return;
                }
                if (!state.drag.active) return;
                const dx = event.clientX - state.drag.x;
                const dy = event.clientY - state.drag.y;
                state.drag.x = event.clientX;
                state.drag.y = event.clientY;
                state.drag.rotY += dx * 0.005;
                state.drag.rotX += dy * 0.005;
                state.drag.rotX = Math.max(-1.2, Math.min(-0.15, state.drag.rotX));
                updateRotation();
            },
            pointerup: (event) => {
                state.pointers.delete(event.pointerId);
                state.pinchDistance = state.pointers.size >= 2 ? getPinchDistance() : null;
                state.drag.active = state.pointers.size === 1;
                if (state.drag.active) { const remaining = state.pointers.values().next().value; if (remaining) { state.drag.x = remaining.x; state.drag.y = remaining.y; } }
                canvas.releasePointerCapture(event.pointerId);
            },
            pointerleave: (event) => {
                state.pointers.delete(event.pointerId);
                state.pinchDistance = state.pointers.size >= 2 ? getPinchDistance() : null;
                state.drag.active = state.pointers.size === 1;
                if (state.drag.active) { const remaining = state.pointers.values().next().value; if (remaining) { state.drag.x = remaining.x; state.drag.y = remaining.y; } }
                if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
            },
            pointercancel: (event) => {
                state.pointers.delete(event.pointerId);
                state.pinchDistance = state.pointers.size >= 2 ? getPinchDistance() : null;
                state.drag.active = state.pointers.size === 1;
                if (state.drag.active) { const remaining = state.pointers.values().next().value; if (remaining) { state.drag.x = remaining.x; state.drag.y = remaining.y; } }
                if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
            },
            wheel: (event) => {
                const delta = Math.sign(event.deltaY), next = clampZoom(state.zoom + delta * 0.2);
                if (next === state.zoom) return;
                event.preventDefault();
                state.zoom = next; updateCamera();
            }
        };
        canvas.addEventListener("pointerdown", state.handlers.pointerdown);
        canvas.addEventListener("pointermove", state.handlers.pointermove);
        canvas.addEventListener("pointerup", state.handlers.pointerup);
        canvas.addEventListener("pointerleave", state.handlers.pointerleave);
        canvas.addEventListener("pointercancel", state.handlers.pointercancel);
        canvas.addEventListener("wheel", state.handlers.wheel, { passive: false });
    }
    function buildScene() {
        const THREE = window.THREE;
        state.scene = new THREE.Scene();
        state.scene.background = null;
        state.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
        updateCamera();

        const ambient = new THREE.AmbientLight(0xffffff, 0.8);
        state.scene.add(ambient);
        const key = new THREE.DirectionalLight(0xffffff, 0.9);
        key.position.set(1.2, 1.1, 1.5);
        state.scene.add(key);
        const rim = new THREE.DirectionalLight(0xffffff, 0.25);
        rim.position.set(-1, 0.4, -1);
        state.scene.add(rim);

        state.group = new THREE.Group();
        state.scene.add(state.group);

        const segmentsX = 240;
        const segmentsY = 120;
        const geometry = new THREE.PlaneGeometry(2, 1, segmentsX, segmentsY);
        const material = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            metalness: 0,
            roughness: 1,
            displacementScale: state.baseDisplacement * state.exaggeration,
            displacementBias: state.baseBias * state.exaggeration
        });
        state.mesh = new THREE.Mesh(geometry, material);
        state.group.add(state.mesh);
        updateRotation();
    }
    function loadTextures() {
        if (!state.mesh || !window.THREE) return;
        const THREE = window.THREE;
        ensureLoading();
        const token = ++state.loadToken;
        const loader = new THREE.TextureLoader(); loader.setCrossOrigin("anonymous");
        loader.load(state.colorSrc, (colorTex) => {
            if (token !== state.loadToken || !state.mesh) return;
            loader.load(state.heightmapSrc, (heightTex) => {
                if (token !== state.loadToken || !state.mesh) return;
                // Imagery is display color; elevation remains unconverted numeric data.
                colorTex.colorSpace = THREE.SRGBColorSpace;
                state.mesh.material.map = colorTex;
                state.mesh.material.displacementMap = heightTex;
                updateDisplacement();
                state.mesh.material.needsUpdate = true;
                hideLoading();
            }, undefined, () => setError("Heightmap failed to load."));
        }, undefined, () => setError("Color texture failed to load."));
    }
    function setup() {
        if (state.ready) return;
        if (!window.THREE) {
            setError("3D engine not available.");
            return;
        }
        if (!state.container) return;
        state.renderer = new window.THREE.WebGLRenderer({ antialias: true, alpha: true }); state.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        state.renderer.domElement.style.touchAction = "none";
        state.container.appendChild(state.renderer.domElement);
        buildScene();
        attachControls();
        state.canvas.addEventListener("webglcontextrestored", requestRender);
        resize();
        loadTextures();
        state.ready = true;
        state.pendingInit = false;
        if (window.ResizeObserver) {
            if (state.resizeObserver) state.resizeObserver.disconnect(); state.resizeObserver = new ResizeObserver(() => resize()); state.resizeObserver.observe(state.container);
        } else {
            window.addEventListener("resize", resize);
        }
        if (state.running) requestRender();
    }
    function init(options) {
        state.container = options.container || state.container;
        state.heightmapSrc = options.heightmapSrc || state.heightmapSrc;
        state.colorSrc = options.colorSrc || state.colorSrc;
        if (typeof options.exaggeration === "number") state.exaggeration = options.exaggeration;
        if (!state.container) return;
        if (window.THREE) setup();
        else {
            if (state.pendingInit) return;
            state.pendingInit = true;
            state.threeReadyHandler = () => { if (state.pendingInit) setup(); };
            window.addEventListener("three-ready", state.threeReadyHandler, { once: true });
            ensureThreeScript().catch(() => {
                state.pendingInit = false;
                setError("3D engine failed to load.");
            });
        }
    }
    function setVisible(flag) {
        state.running = !!flag;
        if (!state.container) return;
        state.container.style.display = flag ? "block" : "none";
        if (flag) {
            resize();
            updateCamera();
            requestRender();
        }
    }
    function setExaggeration(value) {
        if (typeof value !== "number" || !Number.isFinite(value)) return;
        state.exaggeration = value;
        updateDisplacement();
    }
    function resetView() {
        state.drag.rotX = -0.55;
        state.drag.rotY = 0;
        state.zoom = 2.5;
        updateRotation();
        updateCamera();
    }
    function dispose() {
        state.running = false;
        if (state.animationFrame) cancelAnimationFrame(state.animationFrame);
        state.animationFrame = 0;
        state.pendingInit = false;
        if (state.threeReadyHandler) { window.removeEventListener("three-ready", state.threeReadyHandler); state.threeReadyHandler = null; }
        if (state.resizeObserver) {
            state.resizeObserver.disconnect();
            state.resizeObserver = null;
        }
        window.removeEventListener("resize", resize);
        if (state.canvas) state.canvas.removeEventListener("webglcontextrestored", requestRender);
        if (state.canvas && state.handlers) {
            state.canvas.removeEventListener("pointerdown", state.handlers.pointerdown);
            state.canvas.removeEventListener("pointermove", state.handlers.pointermove);
            state.canvas.removeEventListener("pointerup", state.handlers.pointerup);
            state.canvas.removeEventListener("pointerleave", state.handlers.pointerleave);
            state.canvas.removeEventListener("pointercancel", state.handlers.pointercancel);
            state.canvas.removeEventListener("wheel", state.handlers.wheel);
        }
        if (state.mesh) {
            if (state.mesh.geometry) state.mesh.geometry.dispose();
            if (state.mesh.material) {
                if (state.mesh.material.map) state.mesh.material.map.dispose();
                if (state.mesh.material.displacementMap) state.mesh.material.displacementMap.dispose();
                state.mesh.material.dispose();
            }
        }
        if (state.scene) state.scene.clear();
        if (state.renderer) state.renderer.dispose();
        if (state.container && state.canvas && state.container.contains(state.canvas)) {
            state.container.removeChild(state.canvas);
        }
        if (state.loadingEl && state.container && state.container.contains(state.loadingEl)) {
            state.container.removeChild(state.loadingEl);
        }
        state.canvas = null;
        state.renderer = null;
        state.scene = null;
        state.camera = null;
        state.group = null;
        state.mesh = null;
        state.ready = false;
    }
    return {
        init,
        setVisible,
        setExaggeration,
        resetView,
        zoomByFactor,
        getZoomState,
        dispose
    };
})();
