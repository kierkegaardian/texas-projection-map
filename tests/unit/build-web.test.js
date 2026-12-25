// @vitest-environment node

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "../..");
const output = mkdtempSync(join(tmpdir(), "texas-projection-web-"));

afterEach(() => rmSync(output, { recursive: true, force: true }));

describe("build:web", () => {
  it("uses the runtime manifest instead of copying scratch assets", () => {
    const env = { ...process.env };
    delete env.TXPROJ_BUNDLE_CORE;
    execFileSync(process.execPath, ["scripts/build-web.cjs", "--out-dir", output], { cwd: root, env });

    expect(existsSync(join(output, "index.html"))).toBe(true);
    expect(existsSync(join(output, "warp-geometry.js"))).toBe(true);
    expect(existsSync(join(output, "data/_junk"))).toBe(false);
    expect(existsSync(join(output, "layers-data.js"))).toBe(false);

    const builtIndex = readFileSync(join(output, "index.html"), "utf8");
    const remoteDependency = /<(?:script|link)\b[^>]*\b(?:src|href)=["'](?:https?:)?\/\//i;
    expect(builtIndex).not.toMatch(remoteDependency);
    expect(builtIndex).toContain('<script src="app.bundle.js" defer></script>');
    expect(existsSync(join(output, 'web-build-manifest.json'))).toBe(true);
  });

  it("refuses workspace source directories as build targets", () => {
    expect(() => execFileSync(process.execPath, ["scripts/build-web.cjs", "--out-dir", "data/_junk"], {
      cwd: root,
      stdio: "pipe"
    })).toThrow();
  });

  it("bundles deferred scripts while preserving startup and worker assets", () => {
    execFileSync(process.execPath, ["scripts/build-web.cjs", "--out-dir", output], {
      cwd: root, env: { ...process.env, TXPROJ_BUNDLE_CORE: '1' }
    });
    const html = readFileSync(join(output, 'index.html'), 'utf8');
    expect(html.match(/<script[^>]*\bdefer\b[^>]*>/g)).toEqual(['<script src="app.bundle.js" defer>']);
    expect(html.indexOf('<script src="startup.js"></script>')).toBeLessThan(html.indexOf('app.bundle.js'));
    for (const asset of ['stroke-geometry.js', 'worker-tasks.js', 'projection-worker.js', 'warp-projector.js', 'overlay-worker.js', 'roads-data.js', 'vendor/three.min.js']) {
      expect(readFileSync(join(output, asset)).equals(readFileSync(join(root, asset)))).toBe(true);
    }
    /** @type {{generated:Record<string,string>,builders:Record<string,string>,sources:Array<{path:string}>}} */
    const manifest = JSON.parse(readFileSync(join(output, 'web-build-manifest.json'), 'utf8'));
    for (const [name, hash] of Object.entries(manifest.generated)) {
      expect(createHash('sha256').update(readFileSync(join(output, name))).digest('hex')).toBe(hash);
    }
    for (const [name, hash] of Object.entries(manifest.builders)) {
      expect(createHash('sha256').update(readFileSync(join(root, name))).digest('hex')).toBe(hash);
    }
    expect(manifest.sources.map(source => source.path)).toEqual(
      [...readFileSync(join(root, 'index.html'), 'utf8').matchAll(/<script src="([^"]+)" defer>/g)].map(match => match[1])
    );
  });

  it("retains a separate-script diagnostic build when explicitly requested", () => {
    execFileSync(process.execPath, ["scripts/build-web.cjs", "--out-dir", output], {
      cwd: root, env: { ...process.env, TXPROJ_BUNDLE_CORE: '0' }
    });
    const html = readFileSync(join(output, 'index.html'), 'utf8');
    expect(html).toContain('<script src="app.js" defer></script>');
    expect(html).not.toContain('app.bundle.js');
    expect(existsSync(join(output, 'app.bundle.js'))).toBe(false);
  });
});
