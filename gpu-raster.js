// gpu-raster.js
/* global */

window.TexasGpuRaster = (function() {
    const state = {
        enabled: false,
        host: null,
        canvas: null,
        gl: null,
        program: null,
        buffer: null,
        texture: null,
        attribPos: -1,
        attribUv: -1,
        uniformTex: null,
        dpr: 1,
        width: 0,
        height: 0,
        satelliteSrc: null,
        topoSrc: null,
        satelliteImg: null,
        topoImg: null,
        satelliteLoading: false,
        topoLoading: false,
        activeTextureKind: null,
        meshCacheKey: "",
        meshCacheVertices: null,
        uploadedVertices: null,
        lastOptions: null,
        onImageReady: null,
        transform: { x: 0, y: 0, k: 1 },
        initAttempted: false,
        failureReason: "",
        lastDebugSignature: "",
        clipDefinition: ""
    };
    /** @type {number|null} */
    let repaintFrame = null;
    let contextLost = false;

    function scheduleRepaint() {
        if (repaintFrame !== null || contextLost) return;
        repaintFrame = requestAnimationFrame(() => {
            repaintFrame = null;
            if (state.enabled && state.canvas?.style.display === "block" && state.uploadedVertices) {
                draw(state.uploadedVertices);
            }
        });
    }

    function cancelRepaint() {
        if (repaintFrame !== null) cancelAnimationFrame(repaintFrame);
        repaintFrame = null;
    }

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function emitDebug(payload) {
        if (!window.TexasPerfDebug || !window.TexasPerfDebug.isEnabled || !window.TexasPerfDebug.isEnabled()) return;
        const signature = [
            payload.action || "",
            payload.sourceKind || "",
            payload.step || "",
            payload.meshTriangles || 0,
            payload.meshCache || "",
            payload.failureReason || ""
        ].join("|");
        if (signature === state.lastDebugSignature) return;
        state.lastDebugSignature = signature;
        window.__txGpuRasterDebug = payload;
        if (window.TexasPerfDebug && typeof window.TexasPerfDebug.updateSection === "function") {
            window.TexasPerfDebug.updateSection("gpu", payload);
        }
        console.info(`TexasGpuRaster ${JSON.stringify(payload)}`);
    }

    function createShader(gl, type, source) {
        const shader = gl.createShader(type);
        if (!shader) return null;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            gl.deleteShader(shader);
            return null;
        }
        return shader;
    }

    function createProgram(gl) {
        const vertexSource = `
            attribute vec2 a_pos;
            attribute vec2 a_uv;
            varying vec2 v_uv;
            void main() {
                v_uv = a_uv;
                gl_Position = vec4(a_pos, 0.0, 1.0);
            }
        `;
        const fragmentSource = `
            precision mediump float;
            varying vec2 v_uv;
            uniform sampler2D u_tex;
            void main() {
                gl_FragColor = texture2D(u_tex, v_uv);
            }
        `;
        const vs = createShader(gl, gl.VERTEX_SHADER, vertexSource);
        const fs = createShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
        if (!vs || !fs) return null;
        const program = gl.createProgram();
        if (!program) return null;
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            gl.deleteProgram(program);
            return null;
        }
        return program;
    }

    function ensureCanvas() {
        if (state.canvas) return;
        state.initAttempted = true;
        if (!state.host) {
            state.failureReason = "host-missing";
            return;
        }
        const canvas = document.createElement("canvas");
        canvas.className = "gpu-raster-canvas";
        canvas.style.display = "none";
        const gl = canvas.getContext("webgl", { alpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false })
            || canvas.getContext("experimental-webgl");
        if (!gl) {
            state.failureReason = "webgl-context-failed";
            return;
        }

        const program = createProgram(gl);
        if (!program) {
            state.failureReason = "shader-program-failed";
            return;
        }
        const buffer = gl.createBuffer();
        const texture = gl.createTexture();
        if (!buffer || !texture) {
            state.failureReason = "gpu-resource-allocation-failed";
            return;
        }

        state.canvas = canvas;
        state.clipDefinition = "";
        canvas.addEventListener("webglcontextlost", event => {
            if (state.canvas !== canvas) return;
            event.preventDefault();
            contextLost = true;
            cancelRepaint();
            state.failureReason = "webgl-context-lost";
            if (state.onImageReady) state.onImageReady();
        });
        canvas.addEventListener("webglcontextrestored", () => {
            if (state.canvas !== canvas) return;
            const options = state.lastOptions;
            dispose();
            state.lastOptions = options;
            if (state.onImageReady) state.onImageReady();
        });
        state.gl = gl;
        state.program = program;
        state.buffer = buffer;
        state.texture = texture;
        state.attribPos = gl.getAttribLocation(program, "a_pos");
        state.attribUv = gl.getAttribLocation(program, "a_uv");
        state.uniformTex = gl.getUniformLocation(program, "u_tex");
        state.dpr = clamp(window.devicePixelRatio || 1, 1, 2);

        gl.useProgram(program);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.enableVertexAttribArray(state.attribPos);
        gl.vertexAttribPointer(state.attribPos, 2, gl.FLOAT, false, 16, 0);
        gl.enableVertexAttribArray(state.attribUv);
        gl.vertexAttribPointer(state.attribUv, 2, gl.FLOAT, false, 16, 8);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.uniform1i(state.uniformTex, 0);
        gl.clearColor(0, 0, 0, 0);
        state.failureReason = "";

        state.host.insertBefore(canvas, state.host.firstChild);
        setTransform(state.transform);
    }

    function ensureImage(kind) {
        if (kind !== "satellite" && kind !== "topo") return;
        const imgKey = kind === "satellite" ? "satelliteImg" : "topoImg";
        const loadingKey = kind === "satellite" ? "satelliteLoading" : "topoLoading";
        const src = kind === "satellite" ? state.satelliteSrc : state.topoSrc;
        if (!src || state[imgKey] || state[loadingKey]) return;
        state[loadingKey] = true;
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
            state[imgKey] = img;
            state[loadingKey] = false;
            if (state.lastOptions && sourceKindForMode(state.lastOptions.mode) === kind && state.onImageReady) {
                state.onImageReady();
            }
        };
        img.onerror = () => {
            state[loadingKey] = false;
        };
        img.src = src;
    }

    function resizeIfNeeded(width, height) {
        if (!state.canvas || !state.gl) return;
        const w = Math.max(1, Math.round(width));
        const h = Math.max(1, Math.round(height));
        if (w === state.width && h === state.height) return;
        state.width = w;
        state.height = h;
        state.canvas.style.width = `${w}px`;
        state.canvas.style.height = `${h}px`;
        state.canvas.width = Math.max(1, Math.round(w * state.dpr));
        state.canvas.height = Math.max(1, Math.round(h * state.dpr));
        state.gl.viewport(0, 0, state.canvas.width, state.canvas.height);
    }

    /** Apply the complete published boundary, including islands and holes. @param {string|undefined} clipPath @param {boolean} enabled */
    function setClip(clipPath, enabled) {
        if (!state.canvas) return false;
        if (enabled && !clipPath) {
            clear();
            state.failureReason = "clip-path-missing";
            return false;
        }
        const value = enabled ? clipPath : "none";
        if (state.clipDefinition !== value) {
            state.canvas.style.clipPath = value;
            state.clipDefinition = value;
        }
        return true;
    }

    /** Update the retained clip. False asks the owner to reconcile imagery/fallback.
     * @param {string|undefined} clipPath @param {boolean} enabled @returns {boolean} */
    function updateClip(clipPath, enabled) {
        if (state.lastOptions) state.lastOptions = { ...state.lastOptions, clipPath, clipEnabled: enabled };
        if (!state.enabled || !sourceKindForMode(state.lastOptions?.mode)) return true;
        if (contextLost || state.failureReason) return false;
        if (!state.canvas) return true;
        const previous = state.clipDefinition;
        if (!setClip(clipPath, enabled)) return false;
        if (previous !== state.clipDefinition) scheduleRepaint();
        return true;
    }

    function sourceKindForMode(mode) {
        if (mode === "satellite") return "satellite";
        if (mode === "topo2d") return "topo";
        return null;
    }

    function clear() {
        cancelRepaint();
        if (!state.canvas || !state.gl) return;
        state.canvas.style.display = "none";
        if (!contextLost) state.gl.clear(state.gl.COLOR_BUFFER_BIT);
        emitDebug({
            action: "clear",
            sourceKind: "none",
            ready: !!(state.gl && state.canvas),
            enabled: state.enabled,
            failureReason: state.failureReason || ""
        });
    }

    function uploadTexture(img, kind) {
        if (!state.gl || !state.texture || !img) return false;
        if (state.activeTextureKind === kind) return true;
        try {
            state.gl.bindTexture(state.gl.TEXTURE_2D, state.texture);
            state.gl.pixelStorei(state.gl.UNPACK_FLIP_Y_WEBGL, false);
            state.gl.texImage2D(state.gl.TEXTURE_2D, 0, state.gl.RGBA, state.gl.RGBA, state.gl.UNSIGNED_BYTE, img);
        } catch {
            state.failureReason = "texture-upload-failed";
            return false;
        }
        state.activeTextureKind = kind;
        return true;
    }

    function draw(vertices) {
        if (!state.gl || !state.buffer || contextLost) return;
        const gl = state.gl;
        gl.useProgram(state.program);
        gl.bindTexture(gl.TEXTURE_2D, state.texture);
        gl.viewport(0, 0, state.canvas.width, state.canvas.height);
        gl.clear(gl.COLOR_BUFFER_BIT);
        if (!vertices.length) {
            state.uploadedVertices = vertices;
            return;
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, state.buffer);
        if (state.uploadedVertices !== vertices) {
            gl.bufferData(gl.ARRAY_BUFFER, vertices instanceof Float32Array ? vertices : new Float32Array(vertices), gl.STATIC_DRAW);
            state.uploadedVertices = vertices;
        }
        gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 4);
    }

    function getMeshVertices(options, width, height, step) {
        const cacheKey = options && typeof options.cacheKey === "string" ? `${options.cacheKey}|gpu|${width}|${height}|${step}` : "";
        if (cacheKey && state.meshCacheKey === cacheKey && state.meshCacheVertices instanceof Float32Array) {
            return {
                vertices: state.meshCacheVertices,
                cached: true
            };
        }
        const vertices = options.preparedMesh instanceof Float32Array
            ? options.preparedMesh : TexasRasterMesh.immediate(options.project, width, height, step);
        if (cacheKey) {
            state.meshCacheKey = cacheKey;
            state.meshCacheVertices = vertices;
        } else {
            state.meshCacheKey = "";
            state.meshCacheVertices = null;
        }
        return {
            vertices,
            cached: false
        };
    }

    function init(options = {}) {
        state.host = options.host || null;
        state.satelliteSrc = options.satelliteSrc || state.satelliteSrc;
        state.topoSrc = options.topoSrc || state.topoSrc;
        state.enabled = !!options.enabled;
        state.onImageReady = options.onImageReady || null;
    }

    function setEnabled(enabled) {
        state.enabled = !!enabled;
        if (!state.enabled) clear();
    }

    /** @param {{x: number, y: number, k: number}} transform */
    function setTransform(transform) {
        state.transform = { x: transform.x, y: transform.y, k: transform.k };
        if (!state.canvas) return;
        state.canvas.style.transformOrigin = "0 0";
        state.canvas.style.transform = `translate(${transform.x}px, ${transform.y}px) scale(${transform.k})`;
        scheduleRepaint();
    }

    function update(options = {}) {
        state.lastOptions = options;
        if (!state.enabled) {
            clear();
            emitDebug({
                action: "disabled",
                sourceKind: "none",
                enabled: false,
                ready: !!(state.gl && state.canvas),
                failureReason: ""
            });
            return false;
        }
        const sourceKind = sourceKindForMode(options.mode);
        if (!sourceKind) {
            clear();
            state.failureReason = "";
            return false;
        }
        ensureCanvas();
        if (contextLost) {
            clear();
            state.failureReason = "webgl-context-lost";
            return false;
        }
        if (!state.gl || !state.canvas) {
            if (!state.failureReason) state.failureReason = "webgl-unavailable";
            emitDebug({
                action: "unavailable",
                sourceKind: "none",
                enabled: state.enabled,
                ready: false,
                failureReason: state.failureReason
            });
            return false;
        }
        ensureImage(sourceKind);
        const img = sourceKind === "satellite" ? state.satelliteImg : state.topoImg;
        if (!img || typeof options.project !== "function") {
            clear();
            emitDebug({
                action: "waiting",
                sourceKind,
                enabled: state.enabled,
                ready: true,
                failureReason: !img ? "image-loading" : "project-missing"
            });
            return true;
        }
        const width = options.width || (state.host ? state.host.clientWidth : 0);
        const height = options.height || (state.host ? state.host.clientHeight : 0);
        if (!width || !height) {
            clear();
            emitDebug({
                action: "waiting",
                sourceKind,
                enabled: state.enabled,
                ready: true,
                failureReason: "size-missing"
            });
            return true;
        }
        resizeIfNeeded(width, height);
        if (!setClip(options.clipPath, !!options.clipEnabled)) return false;
        if (!uploadTexture(img, sourceKind)) {
            emitDebug({
                action: "texture-failed",
                sourceKind,
                enabled: state.enabled,
                ready: true,
                failureReason: state.failureReason || "texture-upload-failed"
            });
            return false;
        }

        state.canvas.style.display = "block";
        const step = clamp(Math.round(options.gridStep || 10), 4, 20);
        const mesh = getMeshVertices(options, width, height, step);
        draw(mesh.vertices);
        scheduleRepaint();
        state.failureReason = "";
        emitDebug({
            action: "draw",
            sourceKind,
            enabled: state.enabled,
            ready: true,
            width,
            height,
            step,
            meshTriangles: mesh.vertices.length ? Math.round((mesh.vertices.length / 4) / 3) : 0,
            meshCache: mesh.cached ? "hit" : "miss",
            failureReason: ""
        });
        return true;
    }

    function getStatus() {
        return {
            enabled: state.enabled,
            ready: !!(state.gl && state.canvas),
            failureReason: state.failureReason || "",
            initAttempted: state.initAttempted
        };
    }

    function dispose() {
        cancelRepaint();
        const gl = state.gl;
        if (gl) {
            if (state.texture) gl.deleteTexture(state.texture);
            if (state.buffer) gl.deleteBuffer(state.buffer);
            if (state.program) gl.deleteProgram(state.program);
        }
        if (state.canvas && state.canvas.parentNode) state.canvas.parentNode.removeChild(state.canvas);
        state.canvas = null;
        state.gl = null;
        state.program = null;
        state.buffer = null;
        state.texture = null;
        state.meshCacheKey = "";
        state.meshCacheVertices = null;
        state.uploadedVertices = null;
        state.lastOptions = null;
        state.activeTextureKind = null;
        state.width = 0;
        state.height = 0;
        contextLost = false;
    }

    window.addEventListener("pageshow", scheduleRepaint);
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") scheduleRepaint();
        else cancelRepaint();
    });

    return {
        init,
        setEnabled,
        setTransform,
        update,
        updateClip,
        getStatus,
        dispose
    };
})();
