/* @vitest-environment jsdom */

import { beforeEach, describe, expect, it, vi } from "vitest";

/** @type {any} */
let WorksheetShare;

beforeEach(async () => {
  vi.resetModules();
  delete window.TexasLearningWorksheetShare;
  delete window.Capacitor;
  document.body.innerHTML = "";
});

async function loadAndroidAdapter({ writeFile, share }) {
  window.Capacitor = {
    getPlatform: () => "android",
    Plugins: {
      Filesystem: { writeFile },
      Share: { share }
    }
  };
  await import("../../learning-worksheet-share.js");
  WorksheetShare = window.TexasLearningWorksheetShare;
  return WorksheetShare;
}

function mountElements() {
  const actions = document.createElement("div");
  const status = document.createElement("div");
  const preview = document.createElement("article");
  preview.className = "worksheet-page";
  const heading = document.createElement("h1");
  heading.textContent = "Avery <script>alert(1)</script>";
  preview.appendChild(heading);
  document.body.append(actions, status, preview);
  return { actions, status, preview };
}

describe("TexasLearningWorksheetShare", () => {
  it("writes a self-contained cache file and passes its URI to Android Share", async () => {
    const writeFile = vi.fn().mockResolvedValue({
      uri: "file:///data/user/0/com.texasprojection.app/cache/field-notebook-worksheet.html"
    });
    const share = vi.fn().mockResolvedValue({});
    const adapter = await loadAndroidAdapter({ writeFile, share });
    const elements = mountElements();
    const render = vi.fn();

    const button = adapter.mount({ ...elements, render });
    expect(button.disabled).toBe(false);
    expect(elements.status.textContent).toContain("Android's share sheet");
    button.click();

    await vi.waitFor(() => expect(share).toHaveBeenCalledOnce());
    expect(render).toHaveBeenCalledOnce();
    expect(writeFile).toHaveBeenCalledWith({
      path: "field-notebook-worksheet.html",
      data: expect.stringContaining("<!doctype html>"),
      directory: "CACHE",
      encoding: "utf8"
    });
    const html = writeFile.mock.calls[0][0].data;
    expect(html).toContain("Avery &lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("Avery <script>alert(1)</script>");
    expect(share).toHaveBeenCalledWith({
      title: "Field Notebook Worksheet",
      text: "Open this offline worksheet in a browser to print or save it as PDF.",
      files: ["file:///data/user/0/com.texasprojection.app/cache/field-notebook-worksheet.html"],
      dialogTitle: "Share Field Notebook Worksheet"
    });
    expect(elements.status.textContent).toContain("share sheet opened");
    expect(button.disabled).toBe(false);
  });

  it("keeps preview available and disables export when native plugins are absent", async () => {
    window.Capacitor = { getPlatform: () => "android", Plugins: {} };
    await import("../../learning-worksheet-share.js");
    const elements = mountElements();
    const button = window.TexasLearningWorksheetShare.mount({
      ...elements,
      render: vi.fn()
    });

    expect(button.disabled).toBe(true);
    expect(elements.status.textContent).toContain("sharing is unavailable");
  });

  it("reports native failures without removing the offline preview", async () => {
    const error = new Error("share unavailable");
    const writeFile = vi.fn().mockResolvedValue({ uri: "file:///cache/worksheet.html" });
    const share = vi.fn().mockRejectedValue(error);
    const adapter = await loadAndroidAdapter({ writeFile, share });
    const elements = mountElements();
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const button = adapter.mount({ ...elements, render: vi.fn() });

    button.click();
    await vi.waitFor(() => expect(elements.status.textContent).toContain("Could not export"));
    expect(consoleError).toHaveBeenCalledWith("Worksheet export failed.", error);
    expect(elements.preview.isConnected).toBe(true);
    expect(button.disabled).toBe(false);
    consoleError.mockRestore();
  });
});
