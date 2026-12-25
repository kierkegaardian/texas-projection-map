// @ts-check
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
/** @param {unknown} value @returns {value is Record<string,unknown>} */
const record=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
/** Validate the offline clue inventory before copying runtime assets. @param {string} root */
function flagAssets(root){
    const manifestPath='data/flags/manifest.json';
    /** @type {unknown} */const manifest=JSON.parse(fs.readFileSync(path.join(root,manifestPath),'utf8'));
    if(!record(manifest)||!Array.isArray(manifest.assets))throw new Error('Invalid flag manifest.');
    /** @type {Set<string>} */const files=new Set();
    for(const asset of manifest.assets){
        if(!record(asset)||typeof asset.file!=='string'||typeof asset.sha256!=='string'
            ||!/^data\/flags\/(?:[a-z]{2}|us-[a-z]{2}|region-northern-cyprus|region-somaliland)\.(?:png|svg)$/.test(asset.file)
            ||!/^[a-f0-9]{64}$/.test(asset.sha256)||files.has(asset.file))throw new Error('Invalid flag asset entry.');
        const bytes=fs.readFileSync(path.join(root,asset.file));
        if(createHash('sha256').update(bytes).digest('hex')!==asset.sha256)throw new Error(`Flag asset changed: ${asset.file}`);
        files.add(asset.file);
    }
    for(const [key,sourceFile] of [['countries','world.json'],['states','states.json']]){
        const entries=manifest[key];
        if(!Array.isArray(entries))throw new Error(`Missing flag inventory: ${key}`);
        /** @type {Set<string>} */const covered=new Set();
        for(const entry of entries){
            if(!record(entry)||typeof entry.name!=='string'||typeof entry.file!=='string'||!files.has(entry.file)||covered.has(entry.name))throw new Error(`Invalid flag mapping: ${key}`);
            covered.add(entry.name);
        }
        /** @type {{features:{properties:{name:string}}[]}} */const source=JSON.parse(fs.readFileSync(path.join(root,sourceFile),'utf8'));
        if(source.features.length!==covered.size||source.features.some(feature=>!covered.has(feature.properties.name)))throw new Error(`Incomplete flag coverage: ${sourceFile}`);
    }
    return [manifestPath,'data/flags/NOTICE.md',...files];
}
module.exports={flagAssets};
