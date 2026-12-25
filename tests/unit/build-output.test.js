// @vitest-environment node
import {it,expect,afterEach} from 'vitest';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,copyFileSync,symlinkSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,parse} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {resolveOutputDirectory}=require('../../scripts/build-output.cjs');
const source=resolve(import.meta.dirname,'../..'),temporary=[];
const temp=()=>{const path=mkdtempSync(join(tmpdir(),'texas-build-boundary-'));temporary.push(path);return path;};
afterEach(()=>{for(const path of temporary.splice(0))rmSync(path,{recursive:true,force:true});});

it('rejects repository, ancestor and source targets after normalization',()=>{
 const parent=temp(),root=join(parent,'repo');mkdirSync(root);
 for(const requested of ['.','www/..',root,'..',parent,parse(root).root,'data','scripts/../data']){
  expect(()=>resolveOutputDirectory(root,requested),requested).toThrow(/Refusing/);
 }
 for(const requested of [undefined,'','--out-dir'])expect(()=>resolveOutputDirectory(root,requested)).toThrow(/requires a directory/);
 expect(resolveOutputDirectory(root,'www')).toBe(join(root,'www'));
 expect(resolveOutputDirectory(root,'.playwright-web')).toBe(join(root,'.playwright-web'));
 expect(resolveOutputDirectory(root,join(parent,'repo-sibling','new'))).toBe(join(parent,'repo-sibling','new'));
});

it('rejects linked leaves and linked parents, including dangling aliases',()=>{
 const parent=temp(),root=join(parent,'repo');mkdirSync(root);mkdirSync(join(root,'data'));
 symlinkSync(root,join(parent,'alias'));symlinkSync(join(parent,'absent'),join(root,'www'));
 expect(()=>resolveOutputDirectory(join(parent,'alias'),root)).toThrow(/repository or its ancestor/);
 expect(()=>resolveOutputDirectory(join(parent,'alias'),join(root,'data'))).toThrow(/workspace source/);
 for(const requested of ['www',join(parent,'alias'),join(parent,'alias','data'),join(parent,'alias','new')]){
  expect(()=>resolveOutputDirectory(root,requested)).toThrow(/symlink/);
 }
 const file=join(parent,'file');writeFileSync(file,'keep');
 expect(()=>resolveOutputDirectory(root,file)).toThrow(/not a directory/);expect(readFileSync(file,'utf8')).toBe('keep');
});

it('rejects dangerous CLI targets before cleanup in a disposable repository',()=>{
 const parent=temp(),root=join(parent,'repo');mkdirSync(root);
 for(const directory of ['scripts','native','data/flags'])mkdirSync(join(root,directory),{recursive:true});
 for(const file of ['scripts/build-web.cjs','scripts/build-output.cjs','scripts/bundle-core.cjs','scripts/flag-assets.cjs','scripts/build-mesh.cjs','native/warp-mesh.c','warp-mesh-bytes.js'])copyFileSync(join(source,file),join(root,file));
 writeFileSync(join(root,'data/flags/manifest.json'),JSON.stringify({assets:[],countries:[],states:[]}));
 for(const file of ['world.json','states.json'])writeFileSync(join(root,file),JSON.stringify({features:[]}));
 const sentinel=join(root,'data/learner-sentinel.txt');writeFileSync(sentinel,'disposable preservation proof');
 symlinkSync(root,join(parent,'alias'));
 for(const requested of ['.',root,parent,join(parent,'alias','data')]){
  let error;
  try{execFileSync(process.execPath,['scripts/build-web.cjs','--out-dir',requested],{cwd:root,stdio:'pipe'});}catch(reason){error=reason;}
  expect(String(error?.stderr),requested).toMatch(/Refusing/);
  expect(readFileSync(sentinel,'utf8')).toBe('disposable preservation proof');
  expect(readFileSync(join(root,'scripts/build-web.cjs'),'utf8')).toBe(readFileSync(join(source,'scripts/build-web.cjs'),'utf8'));
 }
 let aliasError;
 try{execFileSync(process.execPath,['--preserve-symlinks-main',join(parent,'alias/scripts/build-web.cjs'),'--out-dir',root],{cwd:root,stdio:'pipe'});}catch(reason){aliasError=reason;}
 expect(String(aliasError?.stderr)).toMatch(/Refusing to replace the repository/);
 expect(readFileSync(sentinel,'utf8')).toBe('disposable preservation proof');
});
