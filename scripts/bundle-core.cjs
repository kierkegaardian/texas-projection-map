// @ts-check
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { Script } = require('node:vm');

/** @param {string|Buffer} bytes */
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

/**
 * Package classic deferred scripts in their declared order. Standalone files
 * remain available for worker imports, optional loaders and source inspection.
 * @param {string} output
 * @returns {string[]} Generated asset paths.
 */
function bundleCore(output) {
    const indexPath = path.join(output, 'index.html');
    const html = fs.readFileSync(indexPath, 'utf8');
    const pattern = /<script src="([^"]+)" defer><\/script>/g;
    const matches = [...html.matchAll(pattern)];
    const deferredCount = [...html.matchAll(/<script\b[^>]*\bdefer\b[^>]*>/g)].length;
    if (!matches.length || matches.length !== deferredCount) {
        throw new Error('Bundle requires explicit classic deferred script tags.');
    }
    const names = matches.map(match => match[1]);
    if (new Set(names).size !== names.length) throw new Error('Duplicate deferred script.');
    const parts = [];
    const sources = [];
    for (const name of names) {
        if (!/^(?:[\w-]+\/)*[\w.-]+\.js$/.test(name) || name.split('/').includes('..')) {
            throw new Error(`Unsupported bundle source: ${name}`);
        }
        const bytes = fs.readFileSync(path.join(output, name));
        const source = bytes.toString('utf8');
        if (/\b(?:document\s*\.\s*currentScript|import\s*\.\s*meta)\b/.test(source)) {
            throw new Error(`Script depends on its original URL: ${name}`);
        }
        parts.push(`\n;\n/* Source: ${name} */\n${source}\n`);
        sources.push({ path: name, bytes: bytes.length, sha256: sha256(bytes) });
    }
    const bundle = parts.join('');
    // Parse without executing browser code, catching invalid combinations early.
    new Script(bundle, { filename: 'app.bundle.js' });
    let first = true;
    const bundledHtml = html.replace(pattern, () => {
        if (!first) return '';
        first = false;
        return '<script src="app.bundle.js" defer></script>';
    });
    const manifest = {
        formatVersion: 1,
        sourceIndexSha256: sha256(html),
        builders: Object.fromEntries(['bundle-core.cjs', 'build-web.cjs', 'build-output.cjs'].map(name =>
            [`scripts/${name}`, sha256(fs.readFileSync(path.join(__dirname, name)))])),
        sources,
        generated: {
            'index.html': sha256(bundledHtml),
            'app.bundle.js': sha256(bundle)
        }
    };
    fs.writeFileSync(path.join(output, 'app.bundle.js'), bundle);
    fs.writeFileSync(indexPath, bundledHtml);
    fs.writeFileSync(path.join(output, 'web-build-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    return ['app.bundle.js', 'web-build-manifest.json'];
}

module.exports = { bundleCore };
