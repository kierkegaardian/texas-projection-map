// @ts-check
const fs = require('node:fs');
const path = require('node:path');
const workspaceOutputs = new Set(['www', '.playwright-web']);

/** @param {string} parent @param {string} child */
function contains(parent, child) {
    const relative = path.relative(parent, child);
    return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

/** Validate before the caller removes anything. External output directories remain caller-owned.
 * @param {string} root @param {string|undefined} requested @returns {string} */
function resolveOutputDirectory(root, requested) {
    if (!requested || requested.startsWith('--')) throw new Error('--out-dir requires a directory');
    root = path.resolve(root);
    const output = path.resolve(root, requested);
    // Node can preserve an aliased entrypoint; protect the actual source tree too.
    for (const source of new Set([root, fs.realpathSync(root)])) {
        if (contains(output, source)) throw new Error('Refusing to replace the repository or its ancestor with build output');
        if (contains(source, output) && !workspaceOutputs.has(path.relative(source, output))) {
            throw new Error(`Refusing to use workspace source directory as build output: ${path.relative(source, output)}`);
        }
    }
    // A lexical path check alone cannot protect source reached through an alias.
    // Refuse links instead of unlinking an output link or following a linked parent.
    for (let current = output;; current = path.dirname(current)) {
        try {
            const stat = fs.lstatSync(current);
            if (stat.isSymbolicLink()) throw new Error(`Refusing symlink in build output path: ${current}`);
            if (!stat.isDirectory()) throw new Error(`Build output path is not a directory: ${current}`);
        } catch (error) {
            if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 'ENOENT') throw error;
        }
        if (path.dirname(current) === current) break;
    }
    return output;
}

module.exports = { resolveOutputDirectory };
