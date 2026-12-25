// @ts-check

const { test, expect } = require("@playwright/test");

const {
  attachPageGuards,
  blockExternalNetwork,
  waitForMapToRender
} = require("./helpers");

test("loads and renders the map", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  await page.addInitScript(() => localStorage.clear());

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  await expect(page.locator("#view-mode")).toHaveValue("warped");

  const countryCount = await page.locator("path.country").count();
  expect(countryCount).toBeGreaterThan(10);

  guards.assertNoErrors();
});

test("mobile sidebar toggle opens and closes the menu", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  await page.addInitScript(() => localStorage.clear());
  await page.setViewportSize({ width: 390, height: 844 });

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  const sidebar = page.locator("#sidebar");
  const backdrop = page.locator("#sidebar-backdrop");

  await expect(sidebar).toHaveClass(/hidden/);

  await page.click("#toggle-sidebar-btn");
  await expect(sidebar).not.toHaveClass(/hidden/);
  await expect(backdrop).toHaveClass(/visible/);

  // Click on the right side of the backdrop so we don't accidentally hit the sidebar panel.
  const bb = await backdrop.boundingBox();
  if (!bb) throw new Error("Expected #sidebar-backdrop to have a bounding box");
  await page.mouse.click(bb.x + bb.width - 5, bb.y + 5);
  await expect(sidebar).toHaveClass(/hidden/);

  guards.assertNoErrors();
});

test("desktop sidebar starts visible and toggle hides/shows it", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  await page.addInitScript(() => localStorage.clear());
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  const sidebar = page.locator("#sidebar");

  await expect(sidebar).not.toHaveClass(/hidden/);

  await page.click("#toggle-sidebar-btn");
  await expect(sidebar).toHaveClass(/hidden/);

  await page.click("#toggle-sidebar-btn");
  await expect(sidebar).not.toHaveClass(/hidden/);

  guards.assertNoErrors();
});

test("compare mode shows handle and persists split on drag", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  await page.addInitScript(() => localStorage.clear());

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  await page.selectOption("#view-mode", "compare");
  const handle = page.locator("#compare-handle");
  await expect(handle).not.toHaveClass(/hidden/);

  const before = await page.evaluate(() => localStorage.getItem("txproj.compareSplit.v1"));

  const box = await handle.boundingBox();
  expect(box).toBeTruthy();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2);
  await page.mouse.up();

  const after = await page.evaluate(() => localStorage.getItem("txproj.compareSplit.v1"));
  expect(after).not.toBeNull();
  expect(after).not.toBe(before);

  guards.assertNoErrors();
});

test("topography 3D hides the SVG map and shows the terrain container", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  await page.addInitScript(() => localStorage.clear());

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  await page.selectOption("#view-mode", "topo3d");

  await expect(page.locator("body")).toHaveAttribute("data-view-mode", "topo3d");
  await expect(page.locator("#map")).toBeHidden();
  await expect(page.locator("#topo-3d")).toBeVisible();
  await expect(page.locator("#distortion-metrics")).toContainText("3D Topography");

  await expect(page.locator(".topo3d-loading")).toBeHidden();
  // Read inside the draw call: the default framebuffer is not preserved afterward.
  const readTerrainPixels = () => page.evaluate(async () => {
    const canvas = /** @type {HTMLCanvasElement} */ (document.querySelector("#topo-3d canvas"));
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    if (!gl) throw new Error("Terrain WebGL context is unavailable");
    return new Promise(resolve => {
      const draw = gl.drawElements.bind(gl);
      gl.drawElements = (...args) => {
        draw(...args);
        gl.drawElements = draw;
        const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
        gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        let opaque = 0, colorful = 0, border = 0;
        for (let i = 0; i < pixels.length; i += 64) {
          if (pixels[i + 3] < 250) continue;
          opaque++;
          const x = (i / 4) % gl.drawingBufferWidth, y = Math.floor(i / 4 / gl.drawingBufferWidth);
          if (x < gl.drawingBufferWidth * 0.02 || x >= gl.drawingBufferWidth * 0.98 || y < gl.drawingBufferHeight * 0.02 || y >= gl.drawingBufferHeight * 0.98) border++;
          if (Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) - Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) > 20) colorful++;
        }
        resolve({ opaque, colorful, border, error: gl.getError() });
      };
      /** @type {{TexasTopo3D:{resetView:()=>void}}} */ (/** @type {unknown} */ (window)).TexasTopo3D.resetView();
    });
  });
  for (const viewport of [{ width: 412, height: 915 }, { width: 915, height: 412 }]) {
    await page.setViewportSize(viewport);
    await page.evaluate(async () => {
      /** @type {{TexasTopo3D:{setExaggeration:(value:number)=>void}}} */ (/** @type {unknown} */ (window)).TexasTopo3D.setExaggeration(3);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    const colors = await readTerrainPixels();
    expect(colors.error).toBe(0);
    expect(colors.colorful).toBeGreaterThan(100);
    expect(colors.colorful / colors.opaque).toBeGreaterThan(0.2);
    expect(colors.border, "The reset terrain must fit inside the viewport").toBe(0);
  }
  await page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const canvas = /** @type {HTMLCanvasElement} */ (document.querySelector("#topo-3d canvas"));
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    if (!gl) throw new Error("Terrain WebGL context is unavailable");
    const extension = gl.getExtension("WEBGL_lose_context");
    if (!extension) throw new Error("Context recovery test extension is unavailable");
    const probe = { restored: false, draws: 0 };
    canvas.dataset.recoveryRestored = "false";
    canvas.dataset.recoveryDraws = "0";
    const drawElements = gl.drawElements.bind(gl);
    gl.drawElements = (...args) => { probe.draws++; canvas.dataset.recoveryDraws = String(probe.draws); drawElements(...args); };
    canvas.addEventListener("webglcontextlost", () => {
      setTimeout(() => extension.restoreContext(), 100);
    }, { once: true });
    canvas.addEventListener("webglcontextrestored", () => { probe.restored = true; canvas.dataset.recoveryRestored = "true"; }, { once: true });
    extension.loseContext();
  });
  await page.waitForFunction(() => {
    const canvas = document.querySelector("#topo-3d canvas");
    return canvas?.getAttribute("data-recovery-restored") === "true" && Number(canvas.getAttribute("data-recovery-draws")) > 0;
  });

  if (!await page.locator("#view-mode").isVisible()) await page.getByRole("button", { name: "Toggle menu", exact: true }).click();
  await page.selectOption("#view-mode", "warped");
  await expect(page.locator("#map")).toBeVisible();
  await expect(page.locator("#topo-3d")).toBeHidden();

  guards.assertNoErrors();
});
