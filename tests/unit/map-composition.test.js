import {describe,it,expect} from 'vitest';
import '../../map-composition.js';

function fixture(){
 document.body.innerHTML='<div id="host"><svg><defs><clipPath id="container-clip"><path d="M0,0L10,0L10,10Z"/></clipPath></defs><g id="main" transform="translate(10,20) scale(2)"><g id="ghost" clip-path="url(#container-clip)"><path id="original-ghost"/></g><g id="raster"/><g id="world" clip-path="url(#container-clip)"><g id="grid"><path id="original-grid"/></g><g id="land"/></g></g></svg></div>';
 const el=id=>document.getElementById(id);
 const nodes={host:el('host'),main:el('main'),world:el('world'),ghost:el('ghost'),grid:el('grid'),clip:el('container-clip')};
 return {...nodes,composition:TexasMapComposition.create(nodes)};
}
describe('GPU background composition',()=>{
 it('moves original nodes and restores exact order without duplicate geographic paths',()=>{
  const f=fixture(),g=f.grid.firstChild,h=f.ghost.firstChild;
  f.composition.setActive(true);
  expect(f.grid.closest('svg').classList.contains('gpu-vector-background')).toBe(true);
  expect(f.grid.firstChild).toBe(g);expect(f.ghost.firstChild).toBe(h);
  expect(document.querySelectorAll('#original-grid')).toHaveLength(1);
  f.composition.setActive(false);
  expect(Array.from(f.main.children,n=>n.id)).toEqual(['ghost','raster','world']);
  expect(Array.from(f.world.children,n=>n.id)).toEqual(['grid','land']);
  expect(f.ghost.getAttribute('clip-path')).toBe('url(#container-clip)');
 });
 it('synchronizes camera and local clipping, including updated container and toggles',()=>{
  const f=fixture();f.composition.setActive(true);
  const root=f.grid.parentElement;
  expect(root.getAttribute('transform')).toBe('translate(10,20) scale(2)');
  expect(root.getAttribute('clip-path')).toBe('url(#gpu-background-container-clip)');
  expect(f.ghost.hasAttribute('clip-path')).toBe(false);
  const local=document.getElementById('gpu-background-container-clip');
  expect(local.innerHTML).toBe(f.clip.innerHTML);
  const old=local.firstChild;f.composition.sync();expect(local.firstChild).toBe(old);
  f.clip.firstChild.setAttribute('d','M1,1L5,2L3,3Z');f.main.setAttribute('transform','translate(2,3)');
  f.world.removeAttribute('clip-path');f.composition.sync();
  expect(local.innerHTML).toBe(f.clip.innerHTML);expect(root.hasAttribute('clip-path')).toBe(false);
  expect(root.getAttribute('transform')).toBe('translate(2,3)');
  f.composition.dispose();expect(f.grid.parentElement).toBe(f.world);
  expect(document.querySelector('.gpu-vector-background')).toBe(null);
  expect(f.ghost.hasAttribute('clip-path')).toBe(false);
 });
});

describe('GPU background mask ownership',()=>{
 it('copies the full mask locally, follows viewport bounds and restores ghost clipping',()=>{
  const f=fixture();f.composition.dispose();
  const mask=document.createElementNS('http://www.w3.org/2000/svg','mask');
  mask.id='container-alpha-mask';mask.style.maskType='alpha';mask.innerHTML='<path fill="white" fill-rule="evenodd" d="M0,0L10,0L10,10Z"/>';
  for(const [key,value] of Object.entries({x:'-5',y:'-6',width:'80',height:'60',maskUnits:'userSpaceOnUse',maskContentUnits:'userSpaceOnUse'}))mask.setAttribute(key,value);
  f.clip.parentElement.append(mask);f.world.removeAttribute('clip-path');f.world.setAttribute('mask','url(#container-alpha-mask)');f.ghost.setAttribute('mask','url(#container-alpha-mask)');
  const composition=TexasMapComposition.create({...f,mask});composition.setActive(true);
  const group=f.grid.parentElement,local=document.getElementById('gpu-background-container-mask');
  expect(group.getAttribute('mask')).toBe('url(#gpu-background-container-mask)');expect(group.hasAttribute('clip-path')).toBe(false);
  expect(f.ghost.hasAttribute('mask')).toBe(false);expect(local.innerHTML).toBe(mask.innerHTML);expect(local.getAttribute('width')).toBe('80');
  const original=local.firstChild;mask.setAttribute('x','-20');mask.setAttribute('width','120');composition.sync();
  expect(local.firstChild).toBe(original);expect(local.getAttribute('x')).toBe('-20');expect(local.getAttribute('width')).toBe('120');
  mask.firstChild.setAttribute('d','M1,1L8,2L3,9Z');composition.sync();expect(local.innerHTML).toBe(mask.innerHTML);
  f.world.removeAttribute('mask');f.world.setAttribute('clip-path','url(#container-clip)');composition.sync();expect(group.hasAttribute('mask')).toBe(false);expect(group.getAttribute('clip-path')).toBe('url(#gpu-background-container-clip)');
  f.world.removeAttribute('clip-path');f.world.setAttribute('mask','url(#container-alpha-mask)');composition.sync();composition.dispose();
  expect(f.ghost.getAttribute('mask')).toBe('url(#container-alpha-mask)');expect(f.ghost.hasAttribute('clip-path')).toBe(false);expect(f.grid.parentElement).toBe(f.world);
 });
});
