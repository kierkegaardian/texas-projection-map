// @ts-check

const { expect } = require("@playwright/test");

function attachPageGuards(page) {
  const errors = [];

  page.on("pageerror", (err) => errors.push(err));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(new Error(msg.text()));
  });

  return {
    assertNoErrors() {
      expect(errors, errors.map((e) => e.stack || String(e)).join("\n\n")).toEqual([]);
    }
  };
}

async function blockExternalNetwork(page) {
  await page.route("**/*", (route) => {
    const url = route.request().url();
    try {
      const u = new URL(url);
      if (u.protocol !== "http:" && u.protocol !== "https:") return route.continue();
      const host = u.hostname;
      if (host === "127.0.0.1" || host === "localhost") return route.continue();
      return route.abort();
    } catch {
      return route.continue();
    }
  });
}

async function waitForMapToRender(page) {
  await page.waitForSelector("#warp-svg");
  await page.waitForSelector("path.country");
  await page.waitForFunction(() => {
    const el = document.querySelector("path.country");
    const d = el && el.getAttribute("d");
    return typeof d === "string" && d.length > 0;
  });
}

module.exports = {
  attachPageGuards,
  blockExternalNetwork,
  waitForMapToRender
};

