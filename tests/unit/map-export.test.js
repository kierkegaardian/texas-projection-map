// @vitest-environment jsdom
import {describe,it,expect} from 'vitest';
import '../../map-export.js';

const state={
 v:1,containerName:'Texas',viewMode:'compare',baseProjection:'mercator',warpStrength:1,
 radialExponent:1,warpMode:'radial',meshSegments:96,poleLat:90,poleLon:0,poleSpin:0,
 showGhost:false,showGrid:true,heatmap:false,choropleth:'none',
 toggles:{rivers:false,lakes:false,roads:false,cities:false,peaks:false,txCounties:false},
 theme:'modern',skin:'classic',showBorder:true,clip:true,compareSplit:.4
};
function map(id,fill) {
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.id=id;
 const path=document.createElementNS('http://www.w3.org/2000/svg','path');
 path.setAttribute('d','M0 0L20 0L20 20Z');path.style.fill=fill;svg.append(path);
 const hidden=document.createElementNS('http://www.w3.org/2000/svg','foreignObject');
 hidden.setAttribute('style','display:none');svg.append(hidden);
 document.body.append(svg);
 return svg;
}

describe('map export assembly',()=>{
 it('creates a standalone vector SVG with projection metadata and its current styling',()=>{
  document.body.replaceChildren();
  const output=TexasMapExport.buildSvg(map('warp-svg','#bf5700'),800,400,state,{background:'#111'});
  const svg=new DOMParser().parseFromString(output,'image/svg+xml');
  expect(svg.querySelector('parsererror')).toBeNull();
  expect(svg.documentElement.getAttribute('viewBox')).toBe('0 0 800 400');
  expect(svg.querySelector('metadata').textContent).toContain('"containerName":"Texas"');
  expect(svg.querySelector('path').getAttribute('style')).toContain('fill');
  expect(svg.querySelector('foreignObject')).toBeNull();
  expect(output).not.toContain('learner');
 });
 it('includes both live panes and a divider in comparison export',()=>{
  document.body.replaceChildren();
  const output=TexasMapExport.buildSvg(map('warp-svg','#bf5700'),1000,500,state,{left:map('compare-svg','#ccc'),split:.4});
  const svg=new DOMParser().parseFromString(output,'image/svg+xml');
  expect(svg.querySelectorAll('svg svg')).toHaveLength(2);
  expect(svg.querySelector('#export-left rect').getAttribute('width')).toBe('400');
  expect(svg.querySelector('line').getAttribute('x1')).toBe('400');
 });
});
