// @vitest-environment node
// @ts-check

import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";

function extractScriptSrcs(html) {
  /** @type {string[]} */
  const out = [];
  const re = /<script\b[^>]*\bsrc="([^"]+)"[^>]*>\s*<\/script>/g;
  let m;
  while ((m = re.exec(html))) out.push(m[1]);
  return out;
}

function extractTopLevelLexicals(jsText) {
  /** @type {string[]} */
  const names = [];
  const patterns = [
    /^const\s+([A-Za-z_$][\w$]*)\s*=/gm,
    /^let\s+([A-Za-z_$][\w$]*)\s*=/gm,
    /^class\s+([A-Za-z_$][\w$]*)\b/gm
  ];

  for (const re of patterns) {
    let m;
    while ((m = re.exec(jsText))) names.push(m[1]);
  }

  return names;
}

describe("Global Script Lexicals", () => {
  it("does not redeclare top-level const/let/class across scripts loaded by index.html", () => {
    const repoRoot = process.cwd();
    const indexHtml = fs.readFileSync(path.join(repoRoot, "index.html"), "utf8");

    const scripts = extractScriptSrcs(indexHtml)
      .filter((s) => s.endsWith(".js"))
      // Vendor scripts are allowed to do whatever; we only care about our own globals.
      .filter((s) => !s.startsWith("vendor/"));

    /** @type {Map<string, string[]>} */
    const declaredIn = new Map();

    for (const src of scripts) {
      const abs = path.join(repoRoot, src);
      const jsText = fs.readFileSync(abs, "utf8");
      for (const name of extractTopLevelLexicals(jsText)) {
        const list = declaredIn.get(name) || [];
        list.push(src);
        declaredIn.set(name, list);
      }
    }

    const duplicates = [...declaredIn.entries()].filter(([, files]) => files.length > 1);
    expect(
      duplicates,
      duplicates.map(([name, files]) => `${name}: ${files.join(", ")}`).join("\n")
    ).toEqual([]);
  });
});
